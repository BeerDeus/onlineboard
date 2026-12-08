/**
 * Logique pure de l'audio synchronise : position attendue d'un canal, piste suivante, volumes.
 */

export interface PlaybackClock {
  playing: boolean;
  /** Millisecondes (heure serveur) du (re)demarrage. */
  startedAtMs: number;
  /** Position (s) au demarrage. */
  offset: number;
  loop: boolean;
}

export interface PlaybackPosition {
  /** Position (s) a appliquer. */
  position: number;
  /** Lecture terminee (piste non bouclee depassee). */
  ended: boolean;
}

/** Position qu'un client doit jouer a l'instant `nowMs` (heure serveur estimee). */
export function playbackPosition(c: PlaybackClock, nowMs: number, duration: number | null): PlaybackPosition {
  const elapsed = c.playing ? Math.max(0, (nowMs - c.startedAtMs) / 1000) : 0;
  const raw = Math.max(0, c.offset + elapsed);
  if (!duration || !Number.isFinite(duration) || duration <= 0) return { position: raw, ended: false };
  if (c.loop) return { position: raw % duration, ended: false };
  if (raw >= duration) return { position: duration, ended: true };
  return { position: raw, ended: false };
}

export type NextMode = 'loop' | 'sequence' | 'shuffle' | 'sfx';

/**
 * Index de la piste suivante dans une playlist, ou null pour s'arreter.
 * - loop : enchaine et revient au debut ;
 * - sequence : enchaine puis s'arrete ;
 * - shuffle : une autre piste au hasard (en boucle) ;
 * - sfx : jamais d'enchainement.
 */
export function nextTrackIndex(
  mode: NextMode,
  count: number,
  current: number,
  rng: () => number = Math.random,
): number | null {
  if (count <= 0 || mode === 'sfx') return null;
  if (mode === 'sequence') return current + 1 < count ? current + 1 : null;
  if (mode === 'loop') return (current + 1) % count;
  if (count === 1) return 0;
  const pick = Math.floor(rng() * (count - 1));
  return pick >= current ? pick + 1 : pick;
}

/** Une playlist d'une seule piste en boucle se joue en boucle native (sans relance du MJ). */
export function loopsNatively(mode: NextMode, count: number): boolean {
  return count === 1 && (mode === 'loop' || mode === 'shuffle');
}

export interface LocalMix {
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
}

export const DEFAULT_MIX: LocalMix = { master: 0.8, music: 1, sfx: 1, muted: false };

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Volume reel d'un canal chez un client. */
export function mixVolume(channelVolume: number, kind: 'music' | 'sfx', mix: LocalMix): number {
  if (mix.muted) return 0;
  return clamp01(channelVolume) * clamp01(mix.master) * clamp01(kind === 'sfx' ? mix.sfx : mix.music);
}

/** Ecart (s) au-dela duquel un client se recale. */
export const DRIFT_TOLERANCE = 0.35;

/** Faut-il recaler la lecture ? Gere le rebouclage (fin/debut tres proches). */
export function needsResync(
  current: number,
  expected: number,
  duration: number | null,
  loop: boolean,
): boolean {
  let d = Math.abs(current - expected);
  if (loop && duration && duration > 0) d = Math.min(d, duration - d);
  return d > DRIFT_TOLERANCE;
}
