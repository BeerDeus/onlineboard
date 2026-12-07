export const APP_NAME = 'OnlineBoard';
export const APP_URL = 'https://jdr.manaorbit.app';

export const ROLES = ['gm', 'cogm', 'player', 'spectator'] as const;
export type Role = (typeof ROLES)[number];
export const GM_ROLES: readonly Role[] = ['gm', 'cogm'];
export const INVITABLE_ROLES = ['player', 'spectator'] as const satisfies readonly Role[];
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  gm: 'Maître du jeu',
  cogm: 'Co-MJ',
  player: 'Joueur',
  spectator: 'Spectateur',
};

export const CAMPAIGN_STATUSES = ['prep', 'live', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  prep: 'En préparation',
  live: 'Partie en cours',
  archived: 'Archivée',
};

export const LIMITS = {
  campaignName: 80,
  campaignDescription: 2000,
  maxPlayersMin: 1,
  maxPlayersMax: 50,
  displayName: 60,
  inviteLabel: 60,
  inviteCodeLength: 12,
  sessionTitle: 80,
} as const;

export const INVITE_CODE_ALPHABET = '23456789abcdefghijkmnpqrstuvwxyz';

/** Gabarits de systemes de regles proposes a la creation (le moteur complet arrive en phase 3). */
export const SYSTEM_TEMPLATES = {
  blank: { label: 'Vierge', description: 'Tout définir soi-même.' },
  d20: {
    label: 'd20 générique',
    description: 'Caractéristiques, modificateurs, jets d20 — style donjons & dragons.',
  },
  d100: { label: 'd100 (pourcentage)', description: 'Compétences en %, jets sous le seuil.' },
  pool: { label: 'Pool de dés', description: 'Lancer N dés, compter les succès.' },
  narrative: { label: 'Narratif léger', description: '2d6 + attribut, règles minimales.' },
} as const;
export type SystemTemplate = keyof typeof SYSTEM_TEMPLATES;
