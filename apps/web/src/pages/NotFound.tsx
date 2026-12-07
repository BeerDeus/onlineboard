import { Compass } from 'lucide-react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';

export function NotFound() {
  return (
    <div className="mx-auto max-w-xl p-8">
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="Terres inexplorées"
        description="Cette page n’existe pas (ou plus)."
        action={
          <Link to="/app">
            <Button variant="primary">Retour au camp</Button>
          </Link>
        }
      />
    </div>
  );
}

export function RouteError() {
  const err = useRouteError();
  if (isRouteErrorResponse(err) && err.status === 404) return <NotFound />;
  console.error(err);
  return (
    <div className="mx-auto max-w-xl p-8">
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="Un sortilège a échoué"
        description={err instanceof Error ? err.message : 'Erreur inattendue.'}
        action={
          <Button variant="primary" onClick={() => window.location.reload()}>
            Recharger
          </Button>
        }
      />
    </div>
  );
}
