import {
  computeSheet,
  crossedZero,
  currentId,
  fillTemplate,
  matchesWho,
  passesChance,
  regionCenter,
  regionEvents,
  snapToGrid,
} from '@onlineboard/engine';
import type {
  ChatMessage,
  JournalEntry,
  RegionDoc,
  ScriptDoc,
  Token,
  TriggerAction,
  TriggerDoc,
  TriggerEventType,
  WallDoc,
  WithId,
} from '@onlineboard/shared';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { playSfx, playTrack, stopChannel } from '@/features/audio/api';
import { useSound } from '@/features/audio/SoundContext';
import { updateActorField } from '@/features/characters/api';
import { showToPlayers } from '@/features/journal/api';
import {
  PUBLIC,
  sendRoll,
  setActiveScene,
  subscribeTokens,
  toChatRoll,
  updateToken,
} from '@/features/table/api';
import { useTable } from '@/features/table/TableContext';
import { drawFromTable } from '@/features/tools/commands';
import { useCommandContext } from '@/features/tools/hooks';
import { setDoorOpen, subscribeWalls, updateWall } from '@/features/vision/api';
import { errorMessage } from '@/lib/errors';
import { db } from '@/lib/firebase';
import { useSubscription } from '@/lib/useSubscription';
import { markFired, sendNote, subscribeRecentChat, subscribeRegions } from './api';
import { useScripts, useTriggers } from './hooks';
import {
  runScript,
  type ScriptCommand,
  type ScriptResult,
  type ScriptWorld,
  type TokenView,
} from './sandbox';

interface FireContext {
  sceneId: string | null;
  tokenId?: string | null;
  regionId?: string | null;
  wallId?: string | null;
  /** Nom a afficher quand il n'y a pas de jeton (auteur d'un jet…). */
  who?: string;
  args?: Record<string, unknown>;
}

interface AutomationValue {
  /** Ce navigateur execute l'automatisation (un seul onglet MJ a la fois). */
  leader: boolean;
  fire: (t: WithId<TriggerDoc>) => Promise<void>;
  runScriptDoc: (s: WithId<ScriptDoc>, tokenId?: string | null) => Promise<ScriptResult>;
}

const Ctx = createContext<AutomationValue | null>(null);
export const useAutomation = () => useContext(Ctx);

const NO_TOKENS: WithId<Token>[] = [];
const NO_REGIONS: WithId<RegionDoc>[] = [];
const NO_WALLS: WithId<WallDoc>[] = [];

/**
 * Execute les declencheurs N2 et scripts N3 dans le navigateur du MJ (pas de Cloud Functions).
 * Surveille la scene active : deplacements (regions), jauges, portes, combat, jets critiques.
 */
export function AutomationProvider({ children }: { children: ReactNode }) {
  const table = useTable();
  const { cid, uid, isGM, myName, myColor, state, scenes, actors, system, combat } = table;
  const sound = useSound();
  const author = { uid, name: myName, color: myColor };
  const cmd = useCommandContext(author);
  const triggers = useTriggers(isGM ? cid : null);
  const scripts = useScripts(isGM ? cid : null);

  // ---------- Un seul executant par navigateur (Web Locks) ----------
  const [leader, setLeader] = useState(false);
  useEffect(() => {
    if (!isGM) return;
    if (!('locks' in navigator)) {
      setLeader(true);
      return () => setLeader(false);
    }
    const ac = new AbortController();
    let release: () => void = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    navigator.locks
      .request(`ob-automation-${cid}`, { signal: ac.signal }, async () => {
        setLeader(true);
        await held;
      })
      .catch(() => undefined);
    return () => {
      ac.abort();
      release();
      setLeader(false);
    };
  }, [cid, isGM]);

  const sid = isGM ? state.activeSceneId : null;
  const tokens =
    useSubscription<WithId<Token>[]>(leader && sid ? `auto-tokens:${cid}:${sid}` : null, (ok, ko) =>
      subscribeTokens(cid, sid!, true, ok, ko),
    ).data ?? NO_TOKENS;
  const regions =
    useSubscription<WithId<RegionDoc>[]>(leader && sid ? `regions:${cid}:${sid}` : null, (ok, ko) =>
      subscribeRegions(cid, sid!, ok, ko),
    ).data ?? NO_REGIONS;
  const walls =
    useSubscription<WithId<WallDoc>[]>(leader && sid ? `walls:${cid}:${sid}` : null, (ok, ko) =>
      subscribeWalls(cid, sid!, ok, ko),
    ).data ?? NO_WALLS;
  const recent = useSubscription<WithId<ChatMessage>[]>(leader ? `auto-chat:${cid}` : null, (ok, ko) =>
    subscribeRecentChat(cid, ok, ko),
  ).data;

  // Etat le plus recent, lu par les fonctions asynchrones
  const scene = scenes.find((s) => s.id === sid) ?? null;
  const live = {
    triggers: triggers ?? [],
    scripts: scripts ?? [],
    tokens,
    regions,
    walls,
    scene,
    combat,
    actors,
    system,
    playlists: sound.playlists,
    cmd,
    author,
  };
  const ref = useRef(live);
  ref.current = live;
  const onceFired = useRef(new Set<string>());
  /** Jetons deplaces par l'automatisation : leur prochain mouvement ne declenche rien (anti-boucle). */
  const skipMove = useRef(new Set<string>());

  const barOf = (t: WithId<Token>): { value: number; max: number } | null => {
    const { system: sys, actors: acts } = ref.current;
    if (t.actorId && sys?.tokenBar) {
      const a = acts.find((x) => x.id === t.actorId);
      if (a) {
        const c = computeSheet(sys, a.data as never);
        return { value: c.numbers[sys.tokenBar] ?? 0, max: c.numbers[`${sys.tokenBar}.max`] ?? 0 };
      }
    }
    return t.bar ? { value: t.bar.value, max: t.bar.max } : null;
  };

  const applyDamage = async (t: WithId<Token>, amount: number) => {
    const { system: sys, scene: sc } = ref.current;
    const bar = barOf(t);
    if (!bar) throw new Error(`${t.name} n’a pas de jauge.`);
    const value = Math.max(0, Math.min(bar.max || Number.POSITIVE_INFINITY, bar.value - amount));
    if (t.actorId && sys?.tokenBar && ref.current.actors.some((a) => a.id === t.actorId)) {
      await updateActorField(cid, t.actorId, sys.tokenBar, value);
    } else if (t.bar && sc) {
      await updateToken(cid, sc.id, t.id, { bar: { ...t.bar, value } });
    }
  };

  const moveToken = async (t: WithId<Token>, x: number, y: number, snap: boolean) => {
    const sc = ref.current.scene;
    if (!sc) throw new Error('Aucune scène active.');
    const p = snap ? snapToGrid({ ...sc.grid }, { x, y }, t.size) : { x, y };
    skipMove.current.add(t.id);
    await updateToken(cid, sc.id, t.id, { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
  };

  const setCondition = (t: WithId<Token>, c: string, on: boolean) => {
    const sc = ref.current.scene;
    if (!sc) return Promise.resolve();
    const set = new Set(t.conditions);
    if (on) set.add(c);
    else set.delete(c);
    return updateToken(cid, sc.id, t.id, { conditions: [...set] });
  };

  const door = (sceneId: string, wallId: string, state: 'open' | 'close' | 'lock' | 'unlock') => {
    if (state === 'open') return setDoorOpen(cid, sceneId, wallId, true);
    if (state === 'close') return setDoorOpen(cid, sceneId, wallId, false);
    return updateWall(
      cid,
      sceneId,
      wallId,
      state === 'lock' ? { locked: true, open: false } : { locked: false },
    );
  };

  const startPlaylist = async (id: string, stop: boolean) => {
    if (stop) return stopChannel(cid, id);
    const pl = ref.current.playlists.find((p) => p.id === id);
    if (!pl) throw new Error('Playlist introuvable.');
    const i = pl.mode === 'shuffle' ? Math.floor(Math.random() * pl.tracks.length) : 0;
    const tr = pl.tracks[i];
    if (tr) await playTrack(cid, pl.id, pl, tr);
  };

  const showJournal = async (id: string) => {
    const snap = await getDoc(doc(db, 'campaigns', cid, 'journal', id));
    if (!snap.exists()) throw new Error('Page du journal introuvable.');
    await showToPlayers(cid, { id, ...(snap.data() as JournalEntry) });
  };

  const gmAudience = () => ({ visibleTo: ref.current.cmd.gmIds, whisperNames: ['MJ'] });

  const view = (t: WithId<Token>): TokenView => ({
    id: t.id,
    name: t.name,
    x: t.x,
    y: t.y,
    hidden: t.hidden,
    conditions: t.conditions,
    bar: barOf(t),
    player: t.ownerIds.length > 0,
  });

  const runScriptDoc = async (
    s: WithId<ScriptDoc>,
    tokenId?: string | null,
    fc?: FireContext,
    event = 'manual',
  ) => {
    const L = ref.current;
    const token = L.tokens.find((t) => t.id === tokenId) ?? null;
    const world: ScriptWorld = {
      event,
      token: token ? view(token) : null,
      tokens: L.tokens.map(view),
      region: L.regions.find((r) => r.id === fc?.regionId)?.name ?? null,
      round: L.combat.round,
      regions: L.regions.map((r) => ({ id: r.id, name: r.name, ...regionCenter(r.points) })),
      doors: L.walls
        .filter((w) => w.kind === 'door' || w.kind === 'secret')
        .map((w) => ({ id: w.id, open: w.open, locked: w.locked })),
      args: fc?.args ?? {},
    };
    const res = await runScript(s.code, world);
    for (const c of res.commands) {
      try {
        await applyCommand(c);
      } catch (e) {
        res.error ??= `${c.op} : ${errorMessage(e)}`;
      }
    }
    if (res.error) {
      toast.error(`Script « ${s.name} » : ${res.error}`);
      await sendNote(cid, L.author, `⚙ Script « ${s.name} » : ${res.error}`, L.cmd.gmIds).catch(
        () => undefined,
      );
    }
    return res;
  };

  const applyCommand = async (c: ScriptCommand) => {
    const L = ref.current;
    const tok = (id: string) => {
      const t = L.tokens.find((x) => x.id === id);
      if (!t) throw new Error('jeton introuvable sur la scène active');
      return t;
    };
    switch (c.op) {
      case 'chat':
        return void (await sendNote(cid, L.author, c.text, c.secret ? L.cmd.gmIds : null));
      case 'roll': {
        // Le jet a deja ete lance dans le bac a sable : on publie le meme resultat
        const aud = c.secret ? gmAudience() : PUBLIC;
        await addDoc(collection(db, 'campaigns', cid, 'chat'), {
          authorId: uid,
          authorName: L.author.name,
          color: L.author.color,
          kind: 'roll',
          text: c.label,
          roll: toChatRoll(c.result),
          visibleTo: aud.visibleTo.includes('*') ? ['*'] : [...new Set([uid, ...aud.visibleTo])],
          whisperNames: aud.whisperNames,
          createdAt: serverTimestamp(),
        });
        return;
      }
      case 'move':
        return moveToken(tok(c.id), c.x, c.y, true);
      case 'condition':
        return setCondition(tok(c.id), c.condition, c.on);
      case 'damage':
        return applyDamage(tok(c.id), c.amount);
      case 'door':
        if (!L.scene) throw new Error('Aucune scène active.');
        return door(L.scene.id, c.wallId, c.state);
      case 'sound':
        return void (await playSfx(cid, { name: c.name || 'Effet', url: c.url, volume: c.volume }));
      case 'playlist':
        return startPlaylist(c.id, c.stop);
      case 'journal':
        return showJournal(c.id);
      case 'scene':
        return setActiveScene(cid, c.id);
      case 'notify':
        toast.message(c.text);
        return;
    }
  };

  const exec = async (
    a: TriggerAction,
    fc: FireContext,
    token: WithId<Token> | null,
    vars: Record<string, string | number | null>,
  ) => {
    const L = ref.current;
    const fill = (s: string) => fillTemplate(s, vars);
    const need = () => {
      if (!token) throw new Error('cette action demande un jeton');
      return token;
    };
    switch (a.type) {
      case 'chat':
        return void (await sendNote(cid, L.author, fill(a.text), a.secret ? L.cmd.gmIds : null));
      case 'roll':
        return void (await sendRoll(
          cid,
          L.author,
          a.formula,
          fill(a.label),
          a.secret ? gmAudience() : PUBLIC,
        ));
      case 'damage': {
        const t = need();
        const r = await sendRoll(cid, L.author, a.formula, `${fill(a.label) || 'Dégâts'} → ${t.name}`);
        return applyDamage(t, r.total);
      }
      case 'condition':
        return setCondition(need(), a.condition, a.add);
      case 'journal':
        return showJournal(a.journalId);
      case 'sound':
        return void (await playSfx(cid, { name: a.name || 'Effet', url: a.url, volume: a.volume }));
      case 'playlist':
        return startPlaylist(a.playlistId, a.stop);
      case 'door':
        return door(a.sceneId || L.scene?.id || '', a.wallId, a.state);
      case 'teleport': {
        const t = need();
        const r = L.regions.find((x) => x.id === a.regionId);
        if (!r) throw new Error('la région de destination n’est pas sur la scène active');
        const c = regionCenter(r.points);
        return moveToken(t, c.x, c.y, true);
      }
      case 'scene':
        return setActiveScene(cid, a.sceneId);
      case 'table':
        return void (await drawFromTable(L.cmd, a.tableName, a.secret));
      case 'script': {
        const s = L.scripts.find((x) => x.id === a.scriptId);
        if (!s) throw new Error('script introuvable');
        const ev = vars.event == null ? 'manual' : String(vars.event);
        return void (await runScriptDoc(s, token?.id ?? null, fc, ev));
      }
    }
  };

  const fireOne = async (t: WithId<TriggerDoc>, fc: FireContext, eventType: string) => {
    const L = ref.current;
    if (onceFired.current.has(t.id)) return;
    const token = fc.tokenId ? (L.tokens.find((x) => x.id === fc.tokenId) ?? null) : null;
    if (!matchesWho(t.condition, token)) return;
    if (!passesChance(t.condition.chance)) return;
    if (t.condition.once) onceFired.current.add(t.id);
    const regionName = L.regions.find((r) => r.id === fc.regionId)?.name ?? null;
    const vars = {
      jeton: token?.name ?? fc.who ?? '',
      region: regionName,
      round: L.combat.round,
      event: eventType,
    };
    markFired(cid, t.id, t.condition.once).catch(() => undefined);
    const who = token?.name ?? fc.who;
    sendNote(cid, L.author, `⚙ « ${t.name} »${who ? ` — ${who}` : ''}`, L.cmd.gmIds).catch(() => undefined);
    for (const a of t.actions) {
      try {
        await exec(a, fc, token, vars);
      } catch (e) {
        toast.error(`« ${t.name} » : ${errorMessage(e)}`);
      }
    }
  };

  const dispatch = (type: TriggerEventType, fc: FireContext) => {
    for (const t of ref.current.triggers) {
      if (!t.enabled || t.event.type !== type) continue;
      if ((type === 'enter' || type === 'leave') && t.event.regionId !== fc.regionId) continue;
      if (t.event.sceneId && fc.sceneId && t.event.sceneId !== fc.sceneId) continue;
      if (type === 'door-open' && t.event.wallId && t.event.wallId !== fc.wallId) continue;
      void fireOne(t, fc, type);
    }
  };

  // ---------- Deplacements : regions ----------
  const prevPos = useRef<{ sid: string | null; map: Map<string, { x: number; y: number }> } | null>(null);
  useEffect(() => {
    if (!leader || !sid) {
      prevPos.current = null;
      return;
    }
    const map = new Map(tokens.map((t) => [t.id, { x: t.x, y: t.y }]));
    const prev = prevPos.current;
    prevPos.current = { sid, map };
    if (!prev || prev.sid !== sid) return;
    const moving = tokens.filter((t) => {
      const p = prev.map.get(t.id);
      if (!p || (p.x === t.x && p.y === t.y)) return false;
      if (skipMove.current.delete(t.id)) return false;
      return true;
    });
    const step = Math.max(4, (scene?.grid.size ?? 70) / 4);
    for (const ev of regionEvents(prev.map, moving, regions, step))
      dispatch(ev.type, { sceneId: sid, tokenId: ev.tokenId, regionId: ev.regionId });
  }, [tokens, leader, sid]);

  // ---------- Jauges a zero ----------
  const prevBars = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (!leader || !sid) {
      prevBars.current = null;
      return;
    }
    const next = new Map<string, number>();
    for (const t of tokens) {
      const b = barOf(t);
      if (b) next.set(t.id, b.value);
    }
    const prev = prevBars.current;
    prevBars.current = next;
    if (!prev) return;
    for (const [id, v] of next)
      if (crossedZero(prev.get(id), v)) dispatch('bar-zero', { sceneId: sid, tokenId: id });
  }, [tokens, actors, system, leader, sid]);

  // ---------- Portes ----------
  const prevDoors = useRef<Map<string, boolean> | null>(null);
  useEffect(() => {
    if (!leader || !sid) {
      prevDoors.current = null;
      return;
    }
    const next = new Map(
      walls.filter((w) => w.kind === 'door' || w.kind === 'secret').map((w) => [w.id, w.open]),
    );
    const prev = prevDoors.current;
    prevDoors.current = next;
    if (!prev) return;
    for (const [id, open] of next)
      if (open && prev.get(id) === false) dispatch('door-open', { sceneId: sid, wallId: id });
  }, [walls, leader, sid]);

  // ---------- Combat ----------
  const prevCombat = useRef<{ active: boolean; round: number; turn: number } | null>(null);
  useEffect(() => {
    if (!leader) return;
    const now = { active: combat.active, round: combat.round, turn: combat.turn };
    const prev = prevCombat.current;
    prevCombat.current = now;
    if (!prev || !now.active) return;
    if (now.round > prev.round)
      dispatch('round-start', { sceneId: combat.sceneId, who: `round ${now.round}` });
    if (now.round !== prev.round || now.turn !== prev.turn || !prev.active) {
      const c = combat.combatants[currentId(combat) ?? ''];
      if (c) dispatch('turn-start', { sceneId: combat.sceneId, tokenId: c.tokenId, who: c.name });
    }
  }, [combat, leader]);

  // ---------- Jets critiques ----------
  const seenChat = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!leader || !recent) {
      if (!leader) seenChat.current = null;
      return;
    }
    const first = seenChat.current === null;
    seenChat.current ??= new Set();
    for (const m of recent) {
      if (seenChat.current.has(m.id)) continue;
      seenChat.current.add(m.id);
      if (first || m.kind !== 'roll' || m.roll?.crit !== 'success') continue;
      const tok = ref.current.tokens.find((t) => t.ownerIds.includes(m.authorId) && t.layer === 'token');
      dispatch('crit', { sceneId: sid, tokenId: tok?.id ?? null, who: m.authorName });
    }
  }, [recent, leader]);

  // Un declencheur « une fois » vu desactive par le serveur peut etre reactive par le MJ
  useEffect(() => {
    for (const t of triggers ?? []) if (!t.enabled) onceFired.current.delete(t.id);
  }, [triggers]);

  const value: AutomationValue = {
    leader,
    fire: (t) => fireOne(t, { sceneId: sid }, 'manual'),
    runScriptDoc: (s, tokenId) => runScriptDoc(s, tokenId, { sceneId: sid }, 'manual'),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
