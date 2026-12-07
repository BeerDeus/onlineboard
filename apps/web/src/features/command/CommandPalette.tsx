import * as RD from '@radix-ui/react-dialog';
import { CornerDownLeft, Search } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { logout, useCurrentUser } from '@/features/auth/store';
import { useMyCampaigns } from '@/features/campaigns/hooks';
import { cn } from '@/lib/cn';

export const useCommandPalette = create<{ open: boolean; setOpen: (o: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function useCommands(): Command[] {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const { data } = useMyCampaigns(user.uid);
  return useMemo(() => {
    const cmds: Command[] = [
      { id: 'home', group: 'Navigation', label: 'Carnet de campagnes', run: () => navigate('/app') },
      {
        id: 'new',
        group: 'Actions',
        label: 'Nouvelle campagne',
        hint: 'Créer',
        run: () => navigate('/app?new=1'),
      },
    ];
    for (const c of data ?? []) {
      const base = `/app/c/${c.id}`;
      const gm = c.ownerId === user.uid;
      cmds.push({
        id: `${c.id}:hub`,
        group: c.name,
        label: c.name,
        hint: 'Aperçu',
        run: () => navigate(base),
      });
      cmds.push({
        id: `${c.id}:table`,
        group: c.name,
        label: `${c.name} — Table`,
        hint: 'Table',
        run: () => navigate(`/play/${c.id}`),
      });
      cmds.push({
        id: `${c.id}:characters`,
        group: c.name,
        label: `${c.name} — Personnages`,
        hint: 'Personnages',
        run: () => navigate(`${base}/characters`),
      });
      cmds.push({
        id: `${c.id}:members`,
        group: c.name,
        label: `${c.name} — Membres`,
        hint: 'Membres',
        run: () => navigate(`${base}/members`),
      });
      if (gm) {
        cmds.push({
          id: `${c.id}:rules`,
          group: c.name,
          label: `${c.name} — Règles`,
          hint: 'Règles',
          run: () => navigate(`${base}/rules`),
        });
        cmds.push({
          id: `${c.id}:library`,
          group: c.name,
          label: `${c.name} — Bibliothèque`,
          hint: 'Bibliothèque',
          run: () => navigate(`${base}/library`),
        });
        cmds.push({
          id: `${c.id}:invites`,
          group: c.name,
          label: `${c.name} — Invitations`,
          hint: 'Invitations',
          run: () => navigate(`${base}/invites`),
        });
        cmds.push({
          id: `${c.id}:settings`,
          group: c.name,
          label: `${c.name} — Paramètres`,
          hint: 'Paramètres',
          run: () => navigate(`${base}/settings`),
        });
      }
    }
    cmds.push({ id: 'logout', group: 'Compte', label: 'Se déconnecter', run: () => logout() });
    return cmds;
  }, [data, navigate, user.uid]);
}

export function CommandPalette() {
  const { open, setOpen } = useCommandPalette();
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Raccourci global Ctrl/Cmd + K
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useCommandPalette.getState().open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    if (!words.length) return commands.filter((c) => !c.id.includes(':') || c.id.endsWith(':hub'));
    return commands.filter((c) => {
      const hay = norm(`${c.label} ${c.hint ?? ''} ${c.group}`);
      return words.every((w) => hay.includes(w));
    });
  }, [commands, query]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function run(cmd: Command | undefined) {
    if (!cmd) return;
    setOpen(false);
    cmd.run();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  }

  return (
    <RD.Root open={open} onOpenChange={setOpen}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-50 bg-night-950/75 backdrop-blur-[2px]" />
        <RD.Content
          className="panel panel-ornate animate-rise fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 [--cut:18px] [--fill:var(--color-night-900)]"
          aria-describedby={undefined}
        >
          <RD.Title className="sr-only">Palette de commandes</RD.Title>
          <div className="flex items-center gap-3 px-5 pt-4 pb-3">
            <Search className="h-4 w-4 text-wax-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Aller à une campagne, une section, une action…"
              className="h-9 flex-1 bg-transparent text-[15px] text-vellum-50 outline-none placeholder:text-vellum-400/70"
              aria-label="Rechercher une commande"
            />
            <kbd>Échap</kbd>
          </div>
          <div className="rule-double mx-5" />
          <ul ref={listRef} className="max-h-80 overflow-y-auto p-2">
            {results.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-vellum-400">Rien trouvé.</li>
            )}
            {results.map((c, i) => (
              <li key={c.id} data-index={i}>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-current={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(c)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left text-sm',
                    i === active
                      ? 'bg-night-800 text-vellum-50 shadow-[inset_2px_0_0_var(--color-wax-400)]'
                      : 'text-vellum-300',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.hint && <span className="label-mono text-[10px]">{c.hint}</span>}
                  {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-wax-400" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-4 px-5 pb-3 font-mono text-[10px] text-vellum-400">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> naviguer
            </span>
            <span>
              <kbd>↵</kbd> ouvrir
            </span>
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
