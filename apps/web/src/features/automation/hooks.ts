import type {
  JournalEntry,
  Playlist,
  RegionDoc,
  RollTableDoc,
  Scene,
  ScriptDoc,
  TriggerDoc,
  WallDoc,
  WithId,
} from '@onlineboard/shared';
import { subscribePlaylists } from '@/features/audio/api';
import { useJournal } from '@/features/journal/hooks';
import { subscribeScenes } from '@/features/table/api';
import { subscribeTables } from '@/features/tools/api';
import { subscribeWalls } from '@/features/vision/api';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeRegions, subscribeScripts, subscribeTriggers } from './api';

const none = <T>(): T[] => [];

/** `cid` null : pas d'abonnement (joueurs). */
export function useTriggers(cid: string | null) {
  return useSubscription<WithId<TriggerDoc>[]>(cid ? `triggers:${cid}` : null, (ok, ko) =>
    subscribeTriggers(cid!, ok, ko),
  ).data;
}

export function useScripts(cid: string | null) {
  return useSubscription<WithId<ScriptDoc>[]>(cid ? `scripts:${cid}` : null, (ok, ko) =>
    subscribeScripts(cid!, ok, ko),
  ).data;
}

export function useSceneRegions(cid: string, sid: string | null) {
  return (
    useSubscription<WithId<RegionDoc>[]>(sid ? `regions:${cid}:${sid}` : null, (ok, ko) =>
      subscribeRegions(cid, sid!, ok, ko),
    ).data ?? none<WithId<RegionDoc>>()
  );
}

export function useSceneWalls(cid: string, sid: string | null) {
  return (
    useSubscription<WithId<WallDoc>[]>(sid ? `walls:${cid}:${sid}` : null, (ok, ko) =>
      subscribeWalls(cid, sid!, ok, ko),
    ).data ?? none<WithId<WallDoc>>()
  );
}

/** Donnees de reference des formulaires de declencheurs (MJ). */
export function useAutomationRefs(cid: string, uid: string) {
  const scenes = useSubscription<WithId<Scene>[]>(`scenes:${cid}`, (ok, ko) =>
    subscribeScenes(cid, ok, ko),
  ).data;
  const journal = useJournal(cid, uid, true).data;
  const tables = useSubscription<WithId<RollTableDoc>[]>(`tables:${cid}:gm`, (ok, ko) =>
    subscribeTables(cid, true, ok, ko),
  ).data;
  const playlists = useSubscription<WithId<Playlist>[]>(`playlists:${cid}`, (ok, ko) =>
    subscribePlaylists(cid, ok, ko),
  ).data;
  const scripts = useScripts(cid);
  return {
    scenes: scenes ?? none<WithId<Scene>>(),
    journal: journal ?? none<WithId<JournalEntry>>(),
    tables: tables ?? none<WithId<RollTableDoc>>(),
    playlists: playlists ?? none<WithId<Playlist>>(),
    scripts: scripts ?? none<WithId<ScriptDoc>>(),
  };
}

/** Libelle d'une porte : sa case (colonne, ligne) sur la scene. */
export function doorLabel(w: WallDoc, gridSize: number, i: number): string {
  const cx = Math.floor((w.x1 + w.x2) / 2 / gridSize) + 1;
  const cy = Math.floor((w.y1 + w.y2) / 2 / gridSize) + 1;
  const kind = w.kind === 'secret' ? 'Porte secrète' : 'Porte';
  return `${kind} ${i + 1} — case ${cx}, ${cy}`;
}
