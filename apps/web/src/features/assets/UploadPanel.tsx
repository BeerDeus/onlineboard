import { CheckCircle2, ChevronDown, ChevronUp, CircleAlert, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { formatBytes } from '@/lib/bytes';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Spinner } from '@/ui/Spinner';
import { isActive, useUploads } from './uploadStore';

const PHASE: Record<string, string> = {
  queued: 'En attente',
  processing: 'Optimisation…',
  uploading: 'Envoi…',
  finalizing: 'Finalisation…',
  done: 'Terminé',
  error: 'Échec',
  canceled: 'Annulé',
};

/** Panneau flottant de suivi des uploads. */
export function UploadPanel() {
  const { items, cancel, clearFinished } = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  if (!items.length) return null;
  const active = items.filter((i) => isActive(i.status)).length;

  return (
    <div className="surface fixed bottom-4 left-4 z-40 w-[22rem] max-w-[calc(100vw-2rem)] shadow-2xl shadow-black/60">
      <div className="flex items-center justify-between gap-2 border-b border-ink-700/70 px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm text-ink-100">
          {active ? (
            <Spinner className="h-4 w-4 text-gold-400" />
          ) : (
            <Upload className="h-4 w-4 text-gold-400" />
          )}
          {active ? `${active} envoi${active > 1 ? 's' : ''} en cours` : 'Envois terminés'}
        </p>
        <div className="flex items-center gap-1">
          {!active && (
            <Button size="sm" variant="ghost" onClick={clearFinished}>
              Fermer
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={() => setCollapsed((c) => !c)} aria-label="Réduire">
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      {!collapsed && (
        <ul className="max-h-72 divide-y divide-ink-800 overflow-y-auto">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink-100" title={it.name}>
                  {it.name}
                </p>
                <p
                  className={cn('text-xs', it.status === 'error' ? 'text-ember-500' : 'text-ink-400')}
                  title={it.error}
                >
                  {it.status === 'error' ? (it.error ?? PHASE.error) : PHASE[it.status]} ·{' '}
                  {formatBytes(it.size)}
                </p>
                {isActive(it.status) && (
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-[width]"
                      style={{ width: `${Math.round(it.progress * 100)}%` }}
                    />
                  </div>
                )}
              </div>
              {isActive(it.status) ? (
                <Button size="icon" variant="ghost" onClick={() => cancel(it.id)} aria-label="Annuler">
                  <X className="h-4 w-4" />
                </Button>
              ) : it.status === 'done' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-moss-400" />
              ) : (
                <CircleAlert className="h-4 w-4 shrink-0 text-ember-500" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
