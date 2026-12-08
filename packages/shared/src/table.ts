import type { Showcase } from './content';
import type { TimestampLike } from './models';

// ======================= Scenes =======================

export const GRID_TYPES = ['square', 'hex-pointy', 'hex-flat', 'none'] as const;
export type GridType = (typeof GRID_TYPES)[number];
export const GRID_TYPE_LABELS: Record<GridType, string> = {
  square: 'Carrés',
  'hex-pointy': 'Hexagones (pointe en haut)',
  'hex-flat': 'Hexagones (plat en haut)',
  none: 'Aucune',
};

export const DISTANCE_UNITS = ['m', 'ft', 'case', 'km', 'mi'] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];

export interface GridSettings {
  type: GridType;
  /** Taille d'une case en pixels de scene. */
  size: number;
  offsetX: number;
  offsetY: number;
  color: string;
  /** 0..1 */
  opacity: number;
  unit: DistanceUnit;
  /** Distance representee par une case (ex. 1,5 m). */
  unitPerCell: number;
}

export interface SceneBackground {
  assetId: string;
  url: string;
  kind: 'image' | 'video';
}

export interface Scene {
  name: string;
  background: SceneBackground | null;
  /** Dimensions de la scene en pixels. */
  width: number;
  height: number;
  bgColor: string;
  grid: GridSettings;
  /** Les joueurs peuvent-ils dessiner sur cette scene ? */
  playersCanDraw: boolean;
  /** Vision dynamique (absente = tout est visible). */
  vision?: SceneVision | null;
  /** Decor 3D : la scene s'ouvre alors en vue 3D. */
  decor?: SceneDecor | null;
  sortKey: number;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface SceneVision {
  /** Brouillard : les joueurs ne voient que ce que leurs jetons voient. */
  fog: boolean;
  /** Obscurite ambiante 0 (plein jour) .. 1 (nuit noire) : seules les zones eclairees sont visibles. */
  darkness: number;
  /** Les zones deja explorees restent visibles (assombries). */
  explore: boolean;
  /** Horodatage de remise a zero de l'exploration (ms). */
  resetAt: number;
}

export const MODEL_FORMATS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const;
export type ModelFormat = (typeof MODEL_FORMATS)[number];

export interface SceneDecor {
  assetId: string | null;
  url: string;
  ext: ModelFormat;
  /** Emprise au sol (plus grande dimension horizontale), en cases. */
  width: number;
  /** Rotation autour de la verticale, en degres. */
  rotation: number;
  /** Centre du decor en pixels de scene. */
  x: number;
  y: number;
  /** Afficher la carte 2D sous le decor. */
  showMap: boolean;
}

export const DECOR_LIMITS = { minWidth: 1, maxWidth: 400 } as const;

export const DEFAULT_VISION: SceneVision = { fog: true, darkness: 0, explore: true, resetAt: 0 };

export type WallKindData = 'wall' | 'door' | 'secret' | 'window';

export interface WallDoc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: WallKindData;
  open: boolean;
  locked: boolean;
}

export interface LightDoc {
  x: number;
  y: number;
  /** Rayons en cases. */
  bright: number;
  dim: number;
  color: string;
  intensity: number;
  on: boolean;
}

export const DEFAULT_GRID: GridSettings = {
  type: 'square',
  size: 70,
  offsetX: 0,
  offsetY: 0,
  color: '#ebe2cd',
  opacity: 0.18,
  unit: 'm',
  unitPerCell: 1.5,
};

export const SCENE_LIMITS = { minSize: 200, maxSize: 16384, minCell: 16, maxCell: 400 } as const;

// ======================= Tokens =======================

export const TOKEN_LAYERS = ['token', 'object'] as const;
export type TokenLayer = (typeof TOKEN_LAYERS)[number];

export interface TokenBar {
  value: number;
  max: number;
  /** Visible par les joueurs non proprietaires. */
  public: boolean;
}

export interface Token {
  name: string;
  imageUrl: string | null;
  assetId: string | null;
  /** Centre du jeton en pixels de scene. */
  x: number;
  y: number;
  /** Taille en cases. */
  size: number;
  rotation: number;
  layer: TokenLayer;
  /** Masque aux joueurs. */
  hidden: boolean;
  /** Verrouille : non deplacable (sauf MJ). */
  locked: boolean;
  /** Joueurs autorises a deplacer le jeton. */
  ownerIds: string[];
  color: string;
  showName: boolean;
  bar: TokenBar | null;
  conditions: string[];
  /** Fiche liee (la jauge suit alors la ressource du systeme). */
  actorId?: string | null;
  /** Vision (absente = vision normale illimitee). Portees en cases. */
  sight?: { enabled: boolean; range: number | null; darkvision: number } | null;
  /** Lumiere portee (torche…). Rayons en cases. */
  light?: { bright: number; dim: number; color: string } | null;
  /** Figurine 3D (vue 3D / inclinee). */
  model?: TokenModel | null;
  /** Altitude en cases (vue 3D). */
  elevation?: number;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface TokenModel {
  assetId: string | null;
  url: string;
  ext: ModelFormat;
  /** Echelle relative a la taille du jeton (1 = emprise d'une case par taille). */
  scale: number;
}

export const TOKEN_MODEL_LIMITS = { minScale: 0.1, maxScale: 10, maxElevation: 100 } as const;

export const TOKEN_CONDITIONS = [
  'à terre',
  'aveuglé',
  'charmé',
  'empoisonné',
  'effrayé',
  'entravé',
  'étourdi',
  'invisible',
  'inconscient',
  'paralysé',
  'concentré',
  'béni',
] as const;

// ======================= Dessins =======================

export interface Drawing {
  kind: 'free' | 'line';
  /** Coordonnees aplaties [x0, y0, x1, y1, ...] en pixels de scene. */
  points: number[];
  color: string;
  width: number;
  authorId: string;
  createdAt: TimestampLike;
}

export const DRAWING_MAX_POINTS = 2000;

// ======================= Chat & jets =======================

export interface ChatDie {
  v: number;
  /** d = ecarte, x = explose, s = succes, f = echec, c = critique +, k = critique - */
  f?: string;
}

export interface ChatRoll {
  expression: string;
  total: number;
  breakdown: string;
  groups: Array<{ notation: string; sides: number | 'F'; dice: ChatDie[]; pool: boolean }>;
  crit: 'success' | 'failure' | null;
}

export interface ChatMessage {
  authorId: string;
  authorName: string;
  color: string;
  /** draw : tirage de table ; card : carte jouee / montree. */
  kind: 'text' | 'roll' | 'system' | 'draw' | 'card';
  text: string;
  roll: ChatRoll | null;
  /** Titre (nom de la table, du paquet) pour draw / card. */
  title?: string;
  /** Image (carte) pour card. */
  imageUrl?: string | null;
  /** ['*'] = public ; sinon uid autorises (auteur inclus). */
  visibleTo: string[];
  /** Destinataires affiches (chuchotement / jet secret). */
  whisperNames: string[];
  createdAt: TimestampLike;
}

export const CHAT_MAX_LENGTH = 2000;

// ======================= Etat de table =======================

export interface ForcedView {
  sceneId: string;
  x: number;
  y: number;
  scale: number;
  /** Horodatage client (ms) pour declencher le recentrage. */
  nonce: number;
}

export interface TableState {
  /** Scene montree aux joueurs. */
  activeSceneId: string | null;
  forcedView: ForcedView | null;
  /** Document montre en plein ecran aux joueurs. */
  showcase?: Showcase | null;
}

/** Cle d'acces aux canaux temps reel (Realtime Database) d'une campagne. */
export interface RealtimeSecret {
  key: string;
}

// ======================= Personnages =======================

export const ACTOR_KINDS = ['pc', 'npc'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];
export const ACTOR_KIND_LABELS: Record<ActorKind, string> = {
  pc: 'Personnage joueur',
  npc: 'PNJ / créature',
};

export interface Actor {
  name: string;
  kind: ActorKind;
  portraitUrl: string | null;
  /** Joueurs qui controlent la fiche. */
  ownerIds: string[];
  /** ['*'] = visible de toute la table ; sinon uid autorises (le MJ voit tout). */
  readers: string[];
  /** Valeurs des champs du systeme de regles. */
  data: Record<string, unknown>;
  /** Sac (voir InventoryItem du moteur, lu via normalizeInventory). */
  inventory?: unknown[];
  /** Etiquettes du bestiaire (MJ). */
  tags?: string[];
  createdBy: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

/** Notes secretes du MJ sur une fiche (sous-document lisible par le MJ seulement). */
export interface ActorSecret {
  notes: string;
}
