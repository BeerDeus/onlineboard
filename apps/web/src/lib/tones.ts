import type { CampaignStatus, Role } from '@onlineboard/shared';
import type { Tone } from '@/ui/Badge';

export const STATUS_TONE: Record<CampaignStatus, Tone> = {
  prep: 'lapis',
  live: 'verdigris',
  archived: 'neutral',
};
export const ROLE_TONE: Record<Role, Tone> = {
  gm: 'wax',
  cogm: 'ochre',
  player: 'verdigris',
  spectator: 'neutral',
};
