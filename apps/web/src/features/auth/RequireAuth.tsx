import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { FullPageSpinner } from '@/ui/Spinner';
import { useAuth } from './store';

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  const location = useLocation();
  if (status === 'loading') return <FullPageSpinner label="Ouverture du grimoire…" />;
  if (status === 'signedOut') {
    const from = location.pathname + location.search;
    return <Navigate to={`/?from=${encodeURIComponent(from)}`} replace />;
  }
  return <>{children}</>;
}
