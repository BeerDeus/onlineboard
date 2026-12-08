import { ACTOR_KIND_LABELS, type ActorSecret, GM_ROLES } from '@onlineboard/shared';
import { ChevronLeft, Copy, Lock, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { TagInput } from '@/features/assets/TagInput';
import { useCampaignContext } from '@/features/campaigns/hooks';
import {
  deleteActor,
  duplicateActor,
  saveActorSecret,
  subscribeActorSecret,
  updateActor,
} from '@/features/characters/api';
import { CharacterSheet } from '@/features/characters/CharacterSheet';
import { canEditField, useActor, useSheetActions } from '@/features/characters/hooks';
import { PortraitPicker } from '@/features/characters/PortraitPicker';
import { InventoryPanel } from '@/features/items/InventoryPanel';
import { useSystem } from '@/features/rules/hooks';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { EmptyState } from '@/ui/EmptyState';
import { Input, Textarea } from '@/ui/Field';
import { FullPageSpinner } from '@/ui/Spinner';

function SecretNotes({ cid, aid }: { cid: string; aid: string }) {
  const [secret, setSecret] = useState<ActorSecret | null>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => subscribeActorSecret(cid, aid, (s) => setSecret(s)), [cid, aid]);
  useEffect(() => setDraft(secret?.notes ?? ''), [secret?.notes]);
  return (
    <section className="flex flex-col gap-2">
      <p className="label-mono flex items-center gap-1.5 text-wax-400">
        <Lock className="h-3.5 w-3.5" /> Notes secrètes du MJ
      </p>
      <Textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() =>
          draft !== (secret?.notes ?? '') &&
          saveActorSecret(cid, aid, draft).catch((e) => toast.error(errorMessage(e)))
        }
        placeholder="Motivations cachées, secrets, statistiques réelles…"
        className="min-h-32"
      />
      <p className="text-[11px] text-vellum-400">Jamais transmises aux joueurs.</p>
    </section>
  );
}

export function CharacterPage() {
  const { aid } = useParams();
  const { campaign, me, isGM, members } = useCampaignContext();
  const cid = campaign.id;
  const navigate = useNavigate();
  const system = useSystem(cid);
  const actor = useActor(cid, aid);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setName(actor.data?.name ?? ''), [actor.data?.name]);
  const gmIds = useMemo(() => members.filter((m) => GM_ROLES.includes(m.role)).map((m) => m.id), [members]);
  const { onChange, onRoll } = useSheetActions(
    cid,
    system.data,
    actor.data,
    { uid: me.id, name: me.displayName, color: me.color },
    gmIds,
  );

  if (system.loading || actor.loading) return <FullPageSpinner />;
  const a = actor.data;
  const sys = system.data;
  if (!a || !sys) {
    return (
      <EmptyState
        icon={<Lock />}
        title="Fiche introuvable"
        description="Elle a été supprimée, ou elle ne t’est pas accessible."
        action={
          <Link to={`/app/c/${cid}/characters`}>
            <Button>Retour</Button>
          </Link>
        }
      />
    );
  }

  const isOwner = a.ownerIds.includes(me.id);
  const canEditMeta = isGM || isOwner;
  const players = members.filter((m) => m.role === 'player' || m.role === 'cogm');

  return (
    <div className="flex flex-col gap-6">
      <Link
        to={`/app/c/${cid}/characters`}
        className="label-mono inline-flex w-fit items-center gap-1.5 hover:text-vellum-100"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Tous les personnages
      </Link>
      <div className="grid gap-8 xl:grid-cols-[1fr_20rem]">
        <div className="panel panel-ornate p-6 sm:p-8 [--cut:24px]">
          <CharacterSheet
            system={sys}
            name={a.name}
            portraitUrl={a.portraitUrl}
            subtitle={
              <span className="font-mono text-[11px]">
                {ACTOR_KIND_LABELS[a.kind]}
                {a.ownerIds.length > 0 &&
                  ` · ${a.ownerIds.map((id) => members.find((m) => m.id === id)?.displayName ?? '?').join(', ')}`}
              </span>
            }
            data={a.data as never}
            isGM={isGM}
            canEdit={(f) => canEditField(f, a, me.id, isGM)}
            onChange={canEditMeta ? onChange : undefined}
            onRoll={onRoll}
            extraTabs={[
              {
                id: 'bag',
                title: 'Sac',
                content: (
                  <InventoryPanel cid={cid} actor={a} canEdit={canEditMeta} isGM={isGM} onRoll={onRoll} />
                ),
              },
            ]}
          />
        </div>

        <aside className="flex flex-col gap-6 xl:sticky xl:top-24 xl:self-start">
          {canEditMeta && (
            <section className="flex flex-col gap-3">
              <p className="label-mono text-wax-400">Identité</p>
              <Input
                aria-label="Nom"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onBlur={() =>
                  name.trim() &&
                  name !== a.name &&
                  updateActor(cid, a.id, { name: name.trim() }).catch((e) => toast.error(errorMessage(e)))
                }
              />
              <PortraitPicker
                cid={cid}
                uid={me.id}
                isGM={isGM}
                name={a.name}
                value={a.portraitUrl}
                onChange={(url) =>
                  updateActor(cid, a.id, { portraitUrl: url }).catch((e) => toast.error(errorMessage(e)))
                }
              />
            </section>
          )}

          {isGM && (
            <>
              <section className="flex flex-col gap-3">
                <p className="label-mono text-wax-400">Type & visibilité</p>
                <div className="flex gap-1">
                  {(['pc', 'npc'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => updateActor(cid, a.id, { kind: k })}
                      className={
                        a.kind === k
                          ? 'flex-1 bg-wax-500 px-2 py-2 text-xs text-vellum-50'
                          : 'flex-1 bg-night-800 px-2 py-2 text-xs text-vellum-300 hover:text-vellum-50'
                      }
                    >
                      {ACTOR_KIND_LABELS[k]}
                    </button>
                  ))}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200">
                  <input
                    type="checkbox"
                    className="accent-wax-500"
                    checked={a.readers.includes('*')}
                    onChange={(e) =>
                      updateActor(cid, a.id, { readers: e.target.checked ? ['*'] : [...a.ownerIds] }).catch(
                        (err) => toast.error(errorMessage(err)),
                      )
                    }
                  />
                  Fiche visible de toute la table
                </label>
              </section>
              <section className="flex flex-col gap-2">
                <p className="label-mono text-wax-400">Contrôlée par</p>
                {players.length === 0 && (
                  <p className="text-xs text-vellum-400">Aucun joueur dans la campagne.</p>
                )}
                {players.map((m) => {
                  const on = a.ownerIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200"
                    >
                      <input
                        type="checkbox"
                        className="accent-wax-500"
                        checked={on}
                        onChange={() => {
                          const ownerIds = on ? a.ownerIds.filter((x) => x !== m.id) : [...a.ownerIds, m.id];
                          const readers = a.readers.includes('*') ? ['*'] : ownerIds;
                          updateActor(cid, a.id, { ownerIds, readers }).catch((e) =>
                            toast.error(errorMessage(e)),
                          );
                        }}
                      />
                      <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={22} />
                      {m.displayName}
                    </label>
                  );
                })}
              </section>
              <section className="flex flex-col gap-2">
                <p className="label-mono text-wax-400">Étiquettes du bestiaire</p>
                <TagInput
                  value={a.tags ?? []}
                  max={12}
                  label="Étiquette du bestiaire"
                  onChange={(tags) =>
                    updateActor(cid, a.id, { tags }).catch((e) => toast.error(errorMessage(e)))
                  }
                />
              </section>
              <Button
                icon={<Copy className="h-4 w-4" />}
                onClick={() =>
                  duplicateActor(cid, me.id, a)
                    .then((id) => {
                      toast.success('Fiche dupliquée.');
                      navigate(`/app/c/${cid}/characters/${id}`);
                    })
                    .catch((e) => toast.error(errorMessage(e)))
                }
              >
                Dupliquer la fiche
              </Button>
              <SecretNotes cid={cid} aid={a.id} />
            </>
          )}

          {(isGM || (isOwner && a.kind === 'pc')) && (
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(true)}>
              Supprimer la fiche
            </Button>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Supprimer « ${a.name} » ?`}
        description="La fiche sera définitivement supprimée."
        confirmLabel="Supprimer"
        danger
        typeToConfirm={a.name}
        onConfirm={async () => {
          try {
            await deleteActor(cid, a.id, isGM);
            toast.success('Fiche supprimée.');
            navigate(`/app/c/${cid}/characters`);
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </div>
  );
}
