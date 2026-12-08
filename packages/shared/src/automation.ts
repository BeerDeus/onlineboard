import type { TimestampLike } from './models';

/**
 * Automatisation (phase 5.3-5.4).
 * - scenes/{sid}/regions/{rid} : zones de la carte (MJ seul : un piege ne se devine pas).
 * - triggers/{tid}             : « Quand [evenement] si [condition] alors [actions] » (MJ seul).
 * - scripts/{sid}              : scripts N3 (JavaScript en bac a sable QuickJS, MJ seul).
 * Tout s'execute dans le navigateur du MJ (pas de Cloud Functions) : sans MJ a la table, rien ne se declenche.
 */

export interface RegionDoc {
  name: string;
  /** Polygone [x0, y0, x1, y1, ...] en pixels de scene. */
  points: number[];
  color: string;
  createdAt: TimestampLike;
}

export const TRIGGER_EVENTS = [
  'enter',
  'leave',
  'bar-zero',
  'turn-start',
  'round-start',
  'door-open',
  'crit',
  'manual',
] as const;
export type TriggerEventType = (typeof TRIGGER_EVENTS)[number];

export const TRIGGER_EVENT_LABELS: Record<TriggerEventType, string> = {
  enter: 'Un jeton entre dans une région',
  leave: 'Un jeton sort d’une région',
  'bar-zero': 'La jauge d’un jeton tombe à 0',
  'turn-start': 'Début du tour d’un combattant',
  'round-start': 'Début d’un round',
  'door-open': 'Une porte s’ouvre',
  crit: 'Un jet critique (réussite)',
  manual: 'Bouton du MJ',
};

export interface TriggerEvent {
  type: TriggerEventType;
  /** enter / leave */
  regionId: string | null;
  /** Scene concernee (regions, portes) ; null = toutes. */
  sceneId: string | null;
  /** door-open : porte precise ; null = toutes. */
  wallId: string | null;
}

export const TRIGGER_WHO = ['any', 'pc', 'npc', 'named'] as const;
export type TriggerWho = (typeof TRIGGER_WHO)[number];

export const TRIGGER_WHO_LABELS: Record<TriggerWho, string> = {
  any: 'n’importe qui',
  pc: 'un jeton de joueur',
  npc: 'un PNJ',
  named: 'un jeton nommé…',
};

export interface TriggerCondition {
  who: TriggerWho;
  /** who = named : partie du nom du jeton. */
  name: string;
  /** Se desactive apres le premier declenchement. */
  once: boolean;
  /** Probabilite en % (1-100). */
  chance: number;
}

export const TRIGGER_ACTIONS = [
  'chat',
  'roll',
  'damage',
  'condition',
  'journal',
  'sound',
  'playlist',
  'door',
  'teleport',
  'scene',
  'table',
  'script',
] as const;
export type TriggerActionType = (typeof TRIGGER_ACTIONS)[number];

export const TRIGGER_ACTION_LABELS: Record<TriggerActionType, string> = {
  chat: 'Message',
  roll: 'Jet de dés',
  damage: 'Dégâts au jeton',
  condition: 'État du jeton',
  journal: 'Révéler une page du journal',
  sound: 'Jouer un son',
  playlist: 'Lancer / arrêter une playlist',
  door: 'Porte',
  teleport: 'Téléporter le jeton',
  scene: 'Changer de scène',
  table: 'Tirer dans une table',
  script: 'Exécuter un script',
};

export type TriggerAction =
  | { type: 'chat'; text: string; secret: boolean }
  | { type: 'roll'; formula: string; label: string; secret: boolean }
  | { type: 'damage'; formula: string; label: string }
  | { type: 'condition'; condition: string; add: boolean }
  | { type: 'journal'; journalId: string }
  | { type: 'sound'; name: string; url: string; volume: number }
  | { type: 'playlist'; playlistId: string; stop: boolean }
  | { type: 'door'; sceneId: string; wallId: string; state: 'open' | 'close' | 'lock' | 'unlock' }
  | { type: 'teleport'; regionId: string }
  | { type: 'scene'; sceneId: string }
  | { type: 'table'; tableName: string; secret: boolean }
  | { type: 'script'; scriptId: string };

export interface TriggerDoc {
  name: string;
  enabled: boolean;
  event: TriggerEvent;
  condition: TriggerCondition;
  actions: TriggerAction[];
  /** Nombre de declenchements. */
  fired: number;
  sortKey: number;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface ScriptDoc {
  name: string;
  code: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export const AUTOMATION_LIMITS = { actions: 12, regionPoints: 64, script: 20000 } as const;
