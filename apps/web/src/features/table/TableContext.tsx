import type { CombatState, RuleSystem, WallKind } from '@onlineboard/engine';
import type {
  Actor,
  Drawing,
  LightDoc,
  RegionDoc,
  Scene,
  TableState,
  Token,
  WallDoc,
  WithId,
} from '@onlineboard/shared';
import { createContext, useContext } from 'react';
import type { BoardEngine, Tool } from '@/board/BoardEngine';
import type { PresenceEntry } from './realtime';

export type SidebarTab =
  | 'chat'
  | 'sheets'
  | 'journal'
  | 'combat'
  | 'tools'
  | 'scenes'
  | 'tokens'
  | 'audio'
  | 'players';

export interface TableContextValue {
  cid: string;
  uid: string;
  isGM: boolean;
  isOwner: boolean;
  myName: string;
  myColor: string;
  engine: BoardEngine | null;
  state: TableState;
  /** Scene affichee localement (le MJ peut preparer une autre scene que celle des joueurs). */
  sceneId: string | null;
  setSceneId: (id: string | null) => void;
  scene: WithId<Scene> | null;
  scenes: WithId<Scene>[];
  tokens: WithId<Token>[];
  drawings: WithId<Drawing>[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  drawColor: string;
  setDrawColor: (c: string) => void;
  presence: PresenceEntry[];
  realtimeReady: boolean;
  tab: SidebarTab;
  setTab: (t: SidebarTab) => void;
  /** Apercu local d'une scene en cours de reglage (avant ecriture). */
  setPreview: (s: WithId<Scene> | null) => void;
  /** Fiches visibles et systeme de regles (phase 3). */
  actors: WithId<Actor>[];
  system: RuleSystem | null;
  openSheet: (actorId: string) => void;
  /** Tracker de combat (phase 4). */
  combat: CombatState;
  /** Vision (phase 5) */
  walls: WithId<WallDoc>[];
  lights: WithId<LightDoc>[];
  wallKind: WallKind;
  setWallKind: (k: WallKind) => void;
  selectedWall: string | null;
  setSelectedWall: (id: string | null) => void;
  selectedLight: string | null;
  setSelectedLight: (id: string | null) => void;
  /** Automatisation (phase 5.3, MJ) */
  regions: WithId<RegionDoc>[];
  selectedRegion: string | null;
  setSelectedRegion: (id: string | null) => void;
}

export const TableContext = createContext<TableContextValue | null>(null);

export function useTable(): TableContextValue {
  const ctx = useContext(TableContext);
  if (!ctx) throw new Error('useTable hors TableContext');
  return ctx;
}

export const DRAW_COLORS = ['#dc4f2f', '#e2b65c', '#5cc0a8', '#8ea6e6', '#ebe2cd', '#0a0f0e'];
