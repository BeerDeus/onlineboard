import type { CampaignStatus, InvitableRole, Role, SystemTemplate } from './constants';

/** Timestamp Firestore cote client ou serveur (structure minimale commune). */
export interface TimestampLike {
  toMillis(): number;
}

export interface UserProfile {
  displayName: string;
  photoURL: string | null;
  createdAt: TimestampLike;
  lastLoginAt: TimestampLike;
}

export interface Campaign {
  name: string;
  description: string;
  coverUrl: string | null;
  ownerId: string;
  /** Liste des uid membres (sert aux requetes "mes campagnes" et aux regles). */
  memberIds: string[];
  maxPlayers: number;
  /** Nombre de membres de role "player". */
  playerCount: number;
  /** prep = table fermee aux joueurs ; live = session lancee par le MJ. */
  status: CampaignStatus;
  session: CampaignSession;
  system: { template: SystemTemplate };
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface CampaignSession {
  /** Titre de la prochaine session (ex. "Session 3 — La crypte"). */
  title: string;
  /** Heure de debut prevue (affichee en compte a rebours aux joueurs). */
  scheduledAt: TimestampLike | null;
  /** Renseigne quand le MJ lance la partie. */
  startedAt: TimestampLike | null;
}

export interface Member {
  role: Role;
  displayName: string;
  photoURL: string | null;
  color: string;
  /** Code d'invitation utilise pour rejoindre (null pour le createur). */
  inviteCode: string | null;
  joinedAt: TimestampLike;
}

export interface Invite {
  campaignId: string;
  campaignName: string;
  role: InvitableRole;
  label: string;
  /** 0 = illimite */
  maxUses: number;
  uses: number;
  expiresAt: TimestampLike | null;
  active: boolean;
  createdBy: string;
  createdAt: TimestampLike;
}

export type WithId<T> = T & { id: string };
