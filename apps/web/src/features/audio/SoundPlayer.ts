import { DEFAULT_MIX, type LocalMix, mixVolume, needsResync, playbackPosition } from '@onlineboard/engine';
import type { SoundChannel, WithId } from '@onlineboard/shared';
import { tsMillis } from './api';

/** Duree des fondus (s). */
const FADE = 1;
const TICK = 100;
/** Verification de derive toutes les N ticks. */
const DRIFT_EVERY = 20;
const MIX_KEY = 'ob:audio-mix';

interface Entry {
  ch: WithId<SoundChannel>;
  el: HTMLAudioElement;
  /** Volume vise (fondu progressif). */
  target: number;
  /** Retire : fondu de sortie puis liberation. */
  leaving: boolean;
  /** Fin deja signalee pour ce demarrage. */
  endedFor: number | null;
  failed: boolean;
}

export function loadMix(): LocalMix {
  try {
    const raw = localStorage.getItem(MIX_KEY);
    if (raw) return { ...DEFAULT_MIX, ...(JSON.parse(raw) as Partial<LocalMix>) };
  } catch {
    /* stockage indisponible */
  }
  return { ...DEFAULT_MIX };
}

/**
 * Lecteur local des canaux audio de la table. Chaque client calcule la position attendue
 * a partir de l'heure serveur et se recale s'il derive. Elements <audio> simples (pas de Web Audio) :
 * aucun besoin de CORS sur le bucket.
 */
export class SoundPlayer {
  private entries = new Map<string, Entry>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;
  private listeners = new Set<() => void>();
  /** Decalage horloge locale -> serveur (ms). */
  serverOffset = 0;
  mix: LocalMix = loadMix();
  /** Le navigateur refuse la lecture tant que l'utilisateur n'a pas interagi. */
  blocked = false;
  onEnded?: (ch: WithId<SoundChannel>) => void;

  /** Demarre l'horloge des fondus et du recalage (idempotent). */
  start() {
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  now(): number {
    return Date.now() + this.serverOffset;
  }

  private duration(e: Entry): number | null {
    const d = e.el.duration;
    return Number.isFinite(d) && d > 0 ? d : e.ch.duration;
  }

  /** Position attendue d'un canal (s). */
  expected(id: string): { position: number; duration: number | null; ended: boolean } | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const duration = this.duration(e);
    const p = playbackPosition(this.clock(e.ch), this.now(), duration);
    return { ...p, duration };
  }

  private clock(ch: SoundChannel) {
    return { playing: ch.playing, startedAtMs: tsMillis(ch.startedAt), offset: ch.offset, loop: ch.loop };
  }

  sync(channels: WithId<SoundChannel>[]) {
    const ids = new Set(channels.map((c) => c.id));
    for (const [id, e] of this.entries) if (!ids.has(id) && !e.leaving) this.leave(e);
    for (const ch of channels) {
      const e = this.entries.get(ch.id);
      if (e && !e.leaving && e.ch.url === ch.url) {
        e.ch = ch;
        e.el.loop = ch.loop;
        if (e.endedFor !== null && e.endedFor !== tsMillis(ch.startedAt)) e.endedFor = null;
        this.apply(e, true);
      } else {
        if (e) this.leave(e, true);
        this.create(ch);
      }
    }
    this.emit();
  }

  private create(ch: WithId<SoundChannel>) {
    const el = new Audio();
    el.preload = 'auto';
    el.loop = ch.loop;
    el.volume = 0;
    const e: Entry = { ch, el, target: 0, leaving: false, endedFor: null, failed: false };
    el.addEventListener('loadedmetadata', () => this.apply(e, true));
    el.addEventListener('ended', () => {
      if (!e.ch.loop) this.reportEnded(e);
    });
    el.addEventListener('error', () => {
      e.failed = true;
      this.emit();
    });
    el.src = ch.url;
    this.entries.set(ch.id, e);
    this.apply(e, true);
  }

  private leave(e: Entry, immediate = false) {
    e.leaving = true;
    e.target = 0;
    if (immediate || e.el.paused) this.release(e);
  }

  private release(e: Entry) {
    e.el.pause();
    e.el.removeAttribute('src');
    e.el.load();
    if (this.entries.get(e.ch.id) === e) this.entries.delete(e.ch.id);
  }

  private reportEnded(e: Entry) {
    const at = tsMillis(e.ch.startedAt);
    if (e.endedFor === at) return;
    e.endedFor = at;
    this.onEnded?.(e.ch);
  }

  /** Applique l'etat voulu a un element (lecture, position, volume). */
  private apply(e: Entry, seek: boolean) {
    if (e.leaving) return;
    const { ch, el } = e;
    e.target = mixVolume(ch.volume, ch.kind, this.mix);
    if (el.readyState < 1) return; // metadonnees pas encore chargees
    const duration = this.duration(e);
    const p = playbackPosition(this.clock(ch), this.now(), duration);
    if (p.ended) {
      if (!el.paused) el.pause();
      this.reportEnded(e);
      return;
    }
    if (!ch.playing) {
      // Fondu de sortie puis pause (geree par tick)
      e.target = 0;
      if (el.paused && Math.abs(el.currentTime - p.position) > 0.05) el.currentTime = p.position;
      return;
    }
    if (el.paused) {
      el.currentTime = p.position;
      this.play(e);
    } else if (seek && needsResync(el.currentTime, p.position, duration, ch.loop)) {
      el.currentTime = p.position;
    }
  }

  private play(e: Entry) {
    e.el.play().then(
      () => {
        if (this.blocked) {
          this.blocked = false;
          this.emit();
        }
      },
      (err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError' && !this.blocked) {
          this.blocked = true;
          this.emit();
        }
      },
    );
  }

  private tick() {
    this.ticks++;
    const step = TICK / 1000 / FADE;
    for (const e of [...this.entries.values()]) {
      const v = e.el.volume;
      if (Math.abs(v - e.target) > 0.001) {
        e.el.volume = v < e.target ? Math.min(e.target, v + step) : Math.max(e.target, v - step);
      }
      if (e.el.volume <= 0.001 && e.target === 0) {
        if (e.leaving) this.release(e);
        else if (!e.ch.playing && !e.el.paused) e.el.pause();
      }
    }
    if (this.ticks % DRIFT_EVERY === 0) for (const e of this.entries.values()) this.apply(e, true);
  }

  /** A appeler depuis un geste utilisateur (clic sur « Activer le son »). */
  unlock() {
    this.blocked = false;
    for (const e of this.entries.values()) if (!e.leaving) this.apply(e, true);
    this.emit();
  }

  setMix(mix: LocalMix) {
    this.mix = mix;
    try {
      localStorage.setItem(MIX_KEY, JSON.stringify(mix));
    } catch {
      /* stockage indisponible */
    }
    for (const e of this.entries.values()) if (!e.leaving) e.target = mixVolume(e.ch.volume, e.ch.kind, mix);
    this.emit();
  }

  /** Etat d'un canal pour l'interface (MJ). */
  status(id: string): { position: number; duration: number | null; failed: boolean } | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const x = this.expected(id);
    return { position: x?.position ?? 0, duration: x?.duration ?? null, failed: e.failed };
  }

  /** Canaux reellement en train de jouer localement (tests, indicateur). */
  get audible(): number {
    let n = 0;
    for (const e of this.entries.values()) if (!e.leaving && !e.el.paused && e.el.volume > 0) n++;
    return n;
  }

  /** Etat local detaille (tests e2e). */
  snapshot() {
    return [...this.entries.values()].map((e) => ({
      id: e.ch.id,
      name: e.ch.name,
      paused: e.el.paused,
      time: e.el.currentTime,
      volume: e.el.volume,
      expected: this.expected(e.ch.id)?.position ?? null,
      leaving: e.leaving,
    }));
  }

  /** Coupe tout ; `start()` + `sync()` relancent (double montage du mode strict). */
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const e of [...this.entries.values()]) this.release(e);
  }
}
