import type { TimestampLike } from './models';

// ======================= Journal =======================

export const JOURNAL_KINDS = ['page', 'handout', 'note'] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];
export const JOURNAL_KIND_LABELS: Record<JournalKind, string> = {
  page: 'Page',
  handout: 'Aide de jeu',
  note: 'Note de joueur',
};

/**
 * Entree du journal. Pour une page du MJ, `content` est la version publiee
 * (sections secretes non revelees retirees) ; la source complete est dans
 * `journal/{id}/private/gm`.
 */
export interface JournalEntry {
  title: string;
  kind: JournalKind;
  /** Dossier (libre, '' = racine). */
  folder: string;
  imageUrl: string | null;
  content: string;
  /** ['*'] = toute la table ; [] = MJ seul ; sinon uid autorises. */
  readers: string[];
  /** Joueurs qui editent (notes de joueurs). */
  ownerIds: string[];
  createdBy: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface JournalSecret {
  /** Source complete, sections secretes comprises. */
  source: string;
  /** Sections secretes revelees aux lecteurs. */
  revealed: string[];
}

export const JOURNAL_LIMITS = { title: 120, content: 60000, folder: 60 } as const;

/** Affichage plein ecran pousse par le MJ (state/live.showcase). */
export interface Showcase {
  title: string;
  imageUrl: string | null;
  text: string;
  journalId: string | null;
  nonce: number;
}

// ======================= Objets (catalogue du MJ) =======================

export interface Item {
  name: string;
  /** Categorie libre : Arme, Armure, Consommable, Sort, Capacite… */
  category: string;
  /** Texte riche (syntaxe du journal). */
  description: string;
  imageUrl: string | null;
  weight: number;
  /** Valeur affichee (ex. « 15 po »). */
  value: string;
  /** Jet associe (degats, effet…). */
  roll: string | null;
  tags: string[];
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export const ITEM_CATEGORIES = ['Arme', 'Armure', 'Équipement', 'Consommable', 'Trésor', 'Sort', 'Capacité'];

// ======================= Tables aleatoires, paquets, macros =======================

export interface RollTableDoc {
  name: string;
  /** Formule (1d100…) ou null pour un tirage pondere. */
  formula: string | null;
  start: number;
  rows: Array<{ id: string; weight: number; text: string }>;
  /** Visible et tirable par les joueurs. */
  public: boolean;
  folder: string;
  updatedAt: TimestampLike;
}

export interface DeckCard {
  id: string;
  name: string;
  text: string;
  imageUrl: string | null;
}

export interface DeckDoc {
  name: string;
  cards: DeckCard[];
  /** Ids sortis de la pioche (en main ou defausses). Aucun ordre stocke. */
  drawn: string[];
  discard: string[];
  /** Les joueurs piochent eux-memes. */
  public: boolean;
  backUrl: string | null;
  updatedAt: TimestampLike;
}

/** Main d'un joueur pour un paquet : decks/{did}/hands/{uid}. */
export interface Hand {
  cards: string[];
}

/** Macro personnelle : commande de chat (/r, /table, /pioche…) ou texte. */
export interface Macro {
  ownerId: string;
  name: string;
  command: string;
  /** Emplacement de la barre rapide (0-9) ou null. */
  slot: number | null;
  createdAt: TimestampLike;
}

export const MACRO_LIMITS = { name: 40, command: 500, slots: 10 } as const;
