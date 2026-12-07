import { computeSheet, type RuleSystem } from '@onlineboard/engine';
import type { Actor, WithId } from '@onlineboard/shared';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { Avatar } from '@/ui/Avatar';
import { ACTOR_TOKEN_DRAG } from './BoardCanvas';
import { useTable } from './TableContext';

export function CharactersPanel({
  actors,
  system,
  onOpen,
}: {
  actors: WithId<Actor>[];
  system: RuleSystem | null;
  onOpen: (id: string) => void;
}) {
  const { cid, isGM, uid } = useTable();
  if (!system) {
    return (
      <p className="p-6 text-center text-sm text-vellum-400">
        Le MJ n’a pas encore défini les règles du jeu.
      </p>
    );
  }
  const bar = system.tokenBar;
  const groups: Array<[string, WithId<Actor>[]]> = [
    ['Personnages joueurs', actors.filter((a) => a.kind === 'pc')],
    ['PNJ & créatures', actors.filter((a) => a.kind === 'npc')],
  ];
  return (
    <div className="flex flex-col gap-5 p-4">
      {isGM && (
        <p className="text-[11px] text-vellum-400">
          Glisse une fiche sur la carte pour poser un jeton lié (jauge synchronisée).
        </p>
      )}
      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="flex flex-col gap-1">
            <p className="label-mono mb-1 text-wax-400">{title}</p>
            {list.map((a) => {
              const c = bar ? computeSheet(system, a.data as never) : null;
              const v = c && bar ? c.numbers[bar] : undefined;
              const max = c && bar ? c.numbers[`${bar}.max`] : undefined;
              return (
                <button
                  key={a.id}
                  type="button"
                  draggable={isGM}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ACTOR_TOKEN_DRAG, a.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onOpen(a.id)}
                  className="flex items-center gap-3 px-2 py-2 text-left hover:bg-night-800"
                >
                  <Avatar
                    name={a.name}
                    src={a.portraitUrl}
                    size={34}
                    color={a.ownerIds.includes(uid) ? 'var(--color-wax-500)' : undefined}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-vellum-100">{a.name}</span>
                    {v !== undefined && (
                      <span className="block font-mono text-[10px] text-vellum-400">
                        {v}/{max}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </section>
        ) : null,
      )}
      {actors.length === 0 && <p className="text-center text-sm text-vellum-400">Aucune fiche visible.</p>}
      <Link
        to={`/app/c/${cid}/characters`}
        className="label-mono flex items-center gap-1 hover:text-vellum-100"
      >
        Gérer les personnages <ExternalLink className="h-3 w-3" />
      </Link>
    </div>
  );
}
