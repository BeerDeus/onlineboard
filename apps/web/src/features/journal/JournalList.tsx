import { excerpt } from '@onlineboard/engine';
import type { JournalEntry, WithId } from '@onlineboard/shared';
import { BookOpen, FileText, Lock, NotebookPen, ScrollText, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Input } from '@/ui/Field';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const ICON = { page: FileText, handout: ScrollText, note: NotebookPen } as const;

/** Liste groupee par dossier, avec recherche plein texte. */
export function JournalList({
  entries,
  selectedId,
  onSelect,
  dense,
}: {
  entries: WithId<JournalEntry>[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  dense?: boolean;
}) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const nq = norm(q.trim());
    const filtered = nq
      ? entries.filter((e) => norm(`${e.title} ${e.folder} ${e.content}`).includes(nq))
      : entries;
    const map = new Map<string, WithId<JournalEntry>[]>();
    for (const e of filtered) {
      const k = e.kind === 'note' ? '\u0000notes' : e.folder;
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, 'fr'));
  }, [entries, q]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-vellum-400" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher dans le journal"
          aria-label="Chercher dans le journal"
          className="h-10 pl-9 text-sm"
        />
      </div>
      {groups.length === 0 && (
        <p className="px-1 py-4 text-sm text-vellum-400">
          {q ? 'Aucun résultat.' : 'Le journal est vide pour l’instant.'}
        </p>
      )}
      {groups.map(([folder, list]) => (
        <div key={folder || 'root'} className="flex flex-col">
          <p className="label-mono flex items-center gap-2 px-1 pb-1.5 text-[10px]">
            {folder === '\u0000notes' ? (
              <>
                <NotebookPen className="h-3 w-3" /> Notes des joueurs
              </>
            ) : folder ? (
              <>
                <BookOpen className="h-3 w-3" /> {folder}
              </>
            ) : (
              'Sans dossier'
            )}
          </p>
          <ul className="flex flex-col">
            {list.map((e) => {
              const Icon = ICON[e.kind];
              const active = e.id === selectedId;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(e.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 border-l px-3 text-left transition-colors',
                      dense ? 'py-2' : 'py-2.5',
                      active
                        ? 'border-wax-400 bg-gradient-to-r from-wax-500/10 to-transparent text-vellum-50'
                        : 'border-night-700 text-vellum-300 hover:border-vellum-400 hover:text-vellum-50',
                    )}
                  >
                    <Icon
                      className={cn('mt-0.5 h-4 w-4 shrink-0', active ? 'text-wax-400' : 'text-vellum-400')}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{e.title}</span>
                      {!dense && (
                        <span className="block truncate text-xs text-vellum-400">
                          {excerpt(e.content, 80) || '—'}
                        </span>
                      )}
                    </span>
                    {e.readers.includes('*') ? (
                      <Users
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verdigris-400"
                        aria-label="Partagé"
                      />
                    ) : e.readers.length === 0 ? (
                      <Lock
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vellum-400"
                        aria-label="MJ seulement"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
