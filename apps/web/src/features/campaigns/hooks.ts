import { type Campaign, GM_ROLES, type Member, type WithId } from '@onlineboard/shared';
import { createContext, useContext } from 'react';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeCampaign, subscribeMembers, subscribeMyCampaigns } from './api';

export function useMyCampaigns(uid: string) {
  return useSubscription<WithId<Campaign>[]>(`my:${uid}`, (ok, ko) => subscribeMyCampaigns(uid, ok, ko));
}

export function useCampaign(cid: string | undefined) {
  return useSubscription<WithId<Campaign> | null>(cid ?? null, (ok, ko) => subscribeCampaign(cid!, ok, ko));
}

export function useMembers(cid: string | undefined) {
  return useSubscription<WithId<Member>[]>(cid ? `members:${cid}` : null, (ok, ko) =>
    subscribeMembers(cid!, ok, ko),
  );
}

export interface CampaignContextValue {
  campaign: WithId<Campaign>;
  members: WithId<Member>[];
  me: WithId<Member>;
  isGM: boolean;
  isOwner: boolean;
}

export const CampaignContext = createContext<CampaignContextValue | null>(null);

export function useCampaignContext(): CampaignContextValue {
  const ctx = useContext(CampaignContext);
  if (!ctx) throw new Error('useCampaignContext hors CampaignContext');
  return ctx;
}

export const isGMRole = (role: Member['role']) => GM_ROLES.includes(role);
