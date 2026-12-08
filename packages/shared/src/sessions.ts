import type { TimestampLike } from './models';

/** Disponibilité d'un membre pour une session planifiée. */
export type Availability = 'yes' | 'maybe' | 'no';
export const AVAILABILITY_LABELS: Record<Availability, string> = {
  yes: 'Présent',
  maybe: 'Peut-être',
  no: 'Absent',
};

export type SessionStatus = 'planned' | 'done' | 'cancelled';

export interface XpAward {
  actorId: string;
  /** Nom de la fiche au moment de l'attribution (affichage des chroniques). */
  name: string;
  amount: number;
}

/** campaigns/{cid}/sessions/{sid} : planning (à venir) puis chronique (terminée). */
export interface GameSession {
  title: string;
  scheduledAt: TimestampLike | null;
  /** Durée prévue en minutes (rappels d'agenda). */
  durationMin: number;
  status: SessionStatus;
  /** uid → disponibilité ; chaque joueur n'écrit que sa clé. */
  availability: Record<string, Availability>;
  startedAt: TimestampLike | null;
  endedAt: TimestampLike | null;
  /** Résumé en texte riche du journal (Markdown léger). */
  summary: string;
  xp: XpAward[];
  /** XP déjà reportée sur les fiches (champ « xp » du système). */
  xpApplied: boolean;
  createdBy: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export const SESSION_LIMITS = {
  title: 80,
  summary: 20000,
  xpEntries: 60,
  maxDurationMin: 24 * 60,
} as const;

/** Identifiant du champ de fiche qui reçoit l'XP distribuée en fin de session. */
export const XP_FIELD_ID = 'xp';
