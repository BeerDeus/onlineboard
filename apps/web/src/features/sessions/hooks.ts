import type { GameSession, WithId } from '@onlineboard/shared';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeSessions } from './api';

export function useSessions(cid: string) {
  return useSubscription<WithId<GameSession>[]>(`sessions:${cid}`, (ok, ko) =>
    subscribeSessions(cid, ok, ko),
  );
}
