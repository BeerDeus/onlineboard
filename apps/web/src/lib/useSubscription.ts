import { useEffect, useRef, useState } from 'react';

export interface SubState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
}

/**
 * Abonnement temps reel generique.
 * `subscribe` recoit onData/onError et renvoie la fonction de desabonnement.
 * `key` (null = inactif) declenche le reabonnement quand il change.
 */
/** Dernieres valeurs des abonnements `remember` (panneaux remontes sans attente). */
const memory = new Map<string, unknown>();

export function useSubscription<T>(
  key: string | null,
  subscribe: (onData: (d: T) => void, onError: (e: Error) => void) => () => void,
  opts?: { remember?: boolean },
): SubState<T> {
  const remember = !!opts?.remember;
  const [state, setState] = useState<SubState<T>>(() => {
    const cached = remember && key !== null ? (memory.get(key) as T | undefined) : undefined;
    return { data: cached, loading: key !== null && cached === undefined, error: null };
  });

  // La cle resume les dependances : on garde toujours la derniere fonction sans se reabonner.
  const subscribeRef = useRef(subscribe);
  subscribeRef.current = subscribe;

  useEffect(() => {
    if (key === null) {
      setState({ data: undefined, loading: false, error: null });
      return;
    }
    const cached = remember ? (memory.get(key) as T | undefined) : undefined;
    setState((s) => ({ data: cached ?? s.data, loading: cached === undefined, error: null }));
    return subscribeRef.current(
      (data) => {
        if (remember) memory.set(key, data);
        setState({ data, loading: false, error: null });
      },
      (error) => setState({ data: undefined, loading: false, error }),
    );
  }, [key, remember]);

  return state;
}
