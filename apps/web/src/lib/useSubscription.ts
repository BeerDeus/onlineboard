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
export function useSubscription<T>(
  key: string | null,
  subscribe: (onData: (d: T) => void, onError: (e: Error) => void) => () => void,
): SubState<T> {
  const [state, setState] = useState<SubState<T>>({ data: undefined, loading: key !== null, error: null });

  // La cle resume les dependances : on garde toujours la derniere fonction sans se reabonner.
  const subscribeRef = useRef(subscribe);
  subscribeRef.current = subscribe;

  useEffect(() => {
    if (key === null) {
      setState({ data: undefined, loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    return subscribeRef.current(
      (data) => setState({ data, loading: false, error: null }),
      (error) => setState({ data: undefined, loading: false, error }),
    );
  }, [key]);

  return state;
}
