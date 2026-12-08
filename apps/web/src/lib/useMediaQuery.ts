import { useSyncExternalStore } from 'react';

/** Correspondance d'une media query, mise a jour en direct. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Ecran de telephone (en dessous du point de rupture md de Tailwind). */
export const useIsMobile = () => useMediaQuery('(max-width: 767px)');
