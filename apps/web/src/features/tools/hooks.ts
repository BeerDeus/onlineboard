import {
  type DeckDoc,
  GM_ROLES,
  type Hand,
  type Macro,
  type RollTableDoc,
  type WithId,
} from '@onlineboard/shared';
import { useMemo } from 'react';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeDecks, subscribeHand, subscribeMacros, subscribeTables } from './api';
import type { CommandContext } from './commands';

export function useTables(cid: string, isGM: boolean) {
  return useSubscription<WithId<RollTableDoc>[]>(
    `tables:${cid}:${isGM}`,
    (ok, ko) => subscribeTables(cid, isGM, ok, ko),
    { remember: true },
  );
}

export function useDecks(cid: string) {
  return useSubscription<WithId<DeckDoc>[]>(`decks:${cid}`, (ok, ko) => subscribeDecks(cid, ok, ko), {
    remember: true,
  });
}

export function useHand(cid: string, did: string | null, uid: string) {
  return useSubscription<Hand>(did ? `hand:${cid}:${did}:${uid}` : null, (ok, ko) =>
    subscribeHand(cid, did!, uid, ok, ko),
  );
}

export function useMacros(cid: string, uid: string) {
  return useSubscription<WithId<Macro>[]>(`macros:${cid}:${uid}`, (ok, ko) =>
    subscribeMacros(cid, uid, ok, ko),
  );
}

/** Contexte d'execution des commandes (chat, macros, journal). */
export function useCommandContext(author: { uid: string; name: string; color: string }): CommandContext {
  const { campaign, members, isGM } = useCampaignContext();
  const cid = campaign.id;
  const tables = useTables(cid, isGM).data;
  const decks = useDecks(cid).data;
  return useMemo(
    () => ({
      cid,
      author,
      members,
      gmIds: members.filter((m) => GM_ROLES.includes(m.role)).map((m) => m.id),
      tables: tables ?? [],
      decks: decks ?? [],
    }),
    // author est reconstruit a chaque rendu par l'appelant : on compare ses champs
    // biome-ignore lint/correctness/useExhaustiveDependencies: champs d'author compares
    [cid, author.uid, author.name, author.color, members, tables, decks],
  );
}
