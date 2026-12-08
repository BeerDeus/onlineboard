import type { JournalEntry, JournalSecret, WithId } from '@onlineboard/shared';
import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useActors } from '@/features/characters/hooks';
import { sendRoll } from '@/features/table/api';
import { drawFromTable } from '@/features/tools/commands';
import { useCommandContext } from '@/features/tools/hooks';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeJournal, subscribeJournalSecret } from './api';

export function useJournal(cid: string, uid: string, isGM: boolean) {
  return useSubscription<WithId<JournalEntry>[]>(`journal:${cid}:${uid}:${isGM}`, (ok, ko) =>
    subscribeJournal(cid, uid, isGM, ok, ko),
  );
}

export function useJournalSecret(cid: string, id: string | null, enabled: boolean) {
  return useSubscription<JournalSecret | null>(enabled && id ? `jsecret:${cid}:${id}` : null, (ok) =>
    subscribeJournalSecret(cid, id!, ok),
  );
}

export type MentionTarget = { kind: 'actor'; id: string } | { kind: 'journal'; id: string };

/** Index des noms citables avec @[Nom] (personnages et pages visibles). */
export function useMentionIndex(journal: WithId<JournalEntry>[]) {
  const { campaign, me, isGM } = useCampaignContext();
  const actors = useActors(campaign.id, me.id, isGM).data ?? [];
  return useMemo(() => {
    const map = new Map<string, MentionTarget>();
    for (const j of journal) map.set(j.title.toLowerCase(), { kind: 'journal', id: j.id });
    for (const a of actors) map.set(a.name.toLowerCase(), { kind: 'actor', id: a.id });
    return map;
  }, [journal, actors]);
}

/** Jet lance depuis un document : publie dans le chat de la table. */
export function useJournalRoll(title: string) {
  const { campaign, me } = useCampaignContext();
  const ctx = useCommandContext({ uid: me.id, name: me.displayName, color: me.color });
  return useCallback(
    (expression: string, label: string) => {
      const table = /^table\s*:\s*(.+)$/i.exec(expression)?.[1];
      if (table) {
        drawFromTable(ctx, table)
          .then((d) => toast.message(`${d.table} : ${d.text}`, { description: 'Tirage publié dans le chat' }))
          .catch((e) => toast.error(errorMessage(e)));
        return;
      }
      sendRoll(
        campaign.id,
        { uid: me.id, name: me.displayName, color: me.color },
        expression,
        `${title} — ${label}`,
      )
        .then((r) =>
          toast.message(`${label} : ${r.total}`, { description: 'Résultat dans le chat de la table' }),
        )
        .catch((e) => toast.error(errorMessage(e)));
    },
    [campaign.id, me, title, ctx],
  );
}
