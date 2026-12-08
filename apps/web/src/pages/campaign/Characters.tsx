import { computeSheet, initialData } from '@onlineboard/engine';
import type { Actor, WithId } from '@onlineboard/shared';
import { Plus, Search, Skull, UserPlus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { createActor } from '@/features/characters/api';
import { useActors } from '@/features/characters/hooks';
import { useSystem } from '@/features/rules/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Input } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

function ActorCard({
  actor,
  cid,
  barLabel,
  bar,
}: {
  actor: WithId<Actor>;
  cid: string;
  barLabel?: string;
  bar?: { v: number; max: number };
}) {
  const { members } = useCampaignContext();
  const owners = actor.ownerIds.map((id) => members.find((m) => m.id === id)?.displayName).filter(Boolean);
  const ratio = bar && bar.max > 0 ? Math.max(0, Math.min(1, bar.v / bar.max)) : 0;
  return (
    <Link
      to={`/app/c/${cid}/characters/${actor.id}`}
      className="group panel panel-hover animate-rise flex items-center gap-4 p-4 [--cut:16px]"
    >
      <Avatar
        name={actor.name}
        src={actor.portraitUrl}
        size={58}
        color={actor.kind === 'pc' ? 'var(--color-wax-500)' : 'var(--color-night-500)'}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-xl text-vellum-50 group-hover:text-wax-300">{actor.name}</p>
        <p className="truncate font-mono text-[11px] text-vellum-400">
          {actor.kind === 'pc'
            ? owners.length
              ? owners.join(', ')
              : 'Sans joueur'
            : actor.readers.includes('*')
              ? 'PNJ visible'
              : 'PNJ secret'}
          {actor.tags?.length ? ` · #${actor.tags.join(' #')}` : ''}
        </p>
        {bar && (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 bg-night-950">
              <div
                className={
                  ratio > 0.5
                    ? 'h-full bg-verdigris-400'
                    : ratio > 0.25
                      ? 'h-full bg-ochre-400'
                      : 'h-full bg-crimson-500'
                }
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-vellum-300">
              {barLabel} {bar.v}/{bar.max}
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}

export function Characters() {
  const { campaign, isGM, me } = useCampaignContext();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const system = useSystem(campaign.id);
  const actors = useActors(campaign.id, user.uid, isGM);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const all = actors.data ?? [];
  const tags = useMemo(() => [...new Set(all.flatMap((a) => a.tags ?? []))].sort(), [all]);

  if (system.loading || actors.loading) return <FullPageSpinner />;
  const sys = system.data;
  const nq = q
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const list = all.filter(
    (a) =>
      (!tag || (a.tags ?? []).includes(tag)) &&
      (!nq ||
        `${a.name} ${(a.tags ?? []).join(' ')}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .includes(nq)),
  );
  const pcs = list.filter((a) => a.kind === 'pc');
  const npcs = list.filter((a) => a.kind === 'npc');
  const mine = pcs.filter((a) => a.ownerIds.includes(me.id));
  const barField = sys?.tokenBar ? sys.fields.find((f) => f.id === sys.tokenBar) : undefined;

  const barOf = (a: WithId<Actor>) => {
    if (!sys || !barField) return undefined;
    const c = computeSheet(sys, a.data as never);
    return { v: c.numbers[barField.id] ?? 0, max: c.numbers[`${barField.id}.max`] ?? 0 };
  };

  async function newNpc() {
    if (!sys) return;
    setBusy(true);
    try {
      const id = await createActor(campaign.id, user.uid, {
        name: 'Nouveau PNJ',
        kind: 'npc',
        ownerIds: [],
        shared: false,
        portraitUrl: null,
        data: initialData(sys),
      });
      navigate(`/app/c/${campaign.id}/characters/${id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const canCreate = !!sys && (isGM || (sys.creation.enabled && me.role === 'player'));

  return (
    <>
      <PageHeader
        eyebrow="Dramatis personae"
        title="Personnages"
        description={
          isGM
            ? 'Les héros de la table, tes PNJ et tes créatures.'
            : 'Ton personnage et ceux de tes compagnons.'
        }
        actions={
          <>
            {isGM && sys && (
              <Button icon={<Skull className="h-4 w-4" />} loading={busy} onClick={newNpc}>
                Nouveau PNJ
              </Button>
            )}
            {canCreate && (
              <Link to={`/app/c/${campaign.id}/characters/new`}>
                <Button variant="primary" icon={<UserPlus className="h-4 w-4" />}>
                  {isGM ? 'Nouveau PJ' : mine.length ? 'Créer un autre personnage' : 'Créer mon personnage'}
                </Button>
              </Link>
            )}
          </>
        }
      />

      {!sys ? (
        <EmptyState
          icon={<Users />}
          title="Les règles ne sont pas encore écrites"
          description={
            isGM
              ? 'Définis d’abord le système de règles : la fiche en découle.'
              : 'Le MJ prépare le système de jeu. Reviens bientôt !'
          }
          action={
            isGM && (
              <Link to={`/app/c/${campaign.id}/rules`}>
                <Button variant="primary">Définir les règles</Button>
              </Link>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-10">
          {all.length > 3 && (
            <div className="-mb-4 flex flex-wrap items-center gap-3">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-vellum-400" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Chercher un personnage"
                  aria-label="Chercher un personnage"
                  className="h-10 pl-9 text-sm"
                />
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {[null, ...tags].map((t) => (
                    <button
                      key={t ?? 'all'}
                      type="button"
                      onClick={() => setTag(t)}
                      className={cn(
                        'cut-sm px-2.5 py-1 font-mono text-[11px]',
                        tag === t
                          ? 'bg-wax-500/15 text-vellum-50 shadow-[inset_0_0_0_1px_var(--color-wax-400)]'
                          : 'text-vellum-400 hover:text-vellum-50',
                      )}
                    >
                      {t ? `#${t}` : 'Tous'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <p className="label-mono text-wax-400">Personnages joueurs</p>
              <Badge>{pcs.length}</Badge>
            </div>
            {pcs.length === 0 ? (
              <p className="text-sm text-vellum-400">
                {canCreate
                  ? 'Aucun héros pour l’instant.'
                  : 'Aucun héros. Le MJ n’a pas ouvert la création de personnage.'}
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {pcs.map((a) => (
                  <ActorCard
                    key={a.id}
                    actor={a}
                    cid={campaign.id}
                    barLabel={barField?.label}
                    bar={barOf(a)}
                  />
                ))}
              </div>
            )}
          </section>
          {(isGM || npcs.length > 0) && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <p className="label-mono text-wax-400">PNJ & créatures</p>
                <Badge>{npcs.length}</Badge>
              </div>
              {npcs.length === 0 ? (
                <button
                  type="button"
                  onClick={newNpc}
                  className="flex items-center gap-2 border border-dashed border-night-600 px-4 py-6 text-sm text-vellum-400 hover:border-wax-400 hover:text-vellum-100"
                >
                  <Plus className="h-4 w-4 text-wax-400" /> Crée ton premier PNJ ou ta première créature
                </button>
              ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {npcs.map((a) => (
                    <ActorCard
                      key={a.id}
                      actor={a}
                      cid={campaign.id}
                      barLabel={barField?.label}
                      bar={barOf(a)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}
