import type { RuleSystem } from '@onlineboard/engine';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeSystem } from './api';

export function useSystem(cid: string) {
  return useSubscription<RuleSystem | null>(`system:${cid}`, (ok, ko) => subscribeSystem(cid, ok, ko));
}
