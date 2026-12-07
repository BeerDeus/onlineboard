import { type InvitableRole, type Invite, ROLE_LABELS, type WithId } from '@onlineboard/shared';
import { Check, Copy, Link2, Plus, Power, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { useCampaignContext } from '@/features/campaigns/hooks';
import {
  createInvite,
  deleteInvite,
  inviteState,
  inviteUrl,
  setInviteActive,
  subscribeInvites,
} from '@/features/invites/api';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useSubscription } from '@/lib/useSubscription';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Field, Input, Select } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

const STATE_LABEL = {
  ok: ['Active', 'verdigris'],
  inactive: ['Désactivée', 'neutral'],
  expired: ['Expirée', 'crimson'],
  exhausted: ['Épuisée', 'crimson'],
} as const;

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      icon={done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        toast.success('Lien copié !');
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? 'Copié' : 'Copier le lien'}
    </Button>
  );
}

function NewInviteForm() {
  const user = useCurrentUser();
  const { campaign } = useCampaignContext();
  const [role, setRole] = useState<InvitableRole>('player');
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState(0);
  const [expires, setExpires] = useState<string>('7');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const code = await createInvite(campaign.id, campaign.name, user.uid, {
        role,
        label,
        maxUses,
        expiresInDays: expires === 'never' ? null : Number(expires),
      });
      await navigator.clipboard?.writeText(inviteUrl(campaign.id, code)).catch(() => {});
      toast.success('Invitation créée et lien copié !');
      setLabel('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="panel panel-ornate grid gap-5 p-6 sm:grid-cols-2 lg:grid-cols-5 lg:items-end [--cut:18px]"
    >
      <Field label="Rôle">
        {(id) => (
          <Select id={id} value={role} onChange={(e) => setRole(e.target.value as InvitableRole)}>
            <option value="player">{ROLE_LABELS.player}</option>
            <option value="spectator">{ROLE_LABELS.spectator}</option>
          </Select>
        )}
      </Field>
      <Field label="Libellé (optionnel)">
        {(id) => (
          <Input
            id={id}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={60}
            placeholder="Discord du groupe"
          />
        )}
      </Field>
      <Field label="Utilisations">
        {(id) => (
          <Select id={id} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))}>
            <option value={0}>Illimitées</option>
            {[1, 2, 3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Expiration">
        {(id) => (
          <Select id={id} value={expires} onChange={(e) => setExpires(e.target.value)}>
            <option value="1">24 heures</option>
            <option value="7">7 jours</option>
            <option value="30">30 jours</option>
            <option value="never">Jamais</option>
          </Select>
        )}
      </Field>
      <Button type="submit" variant="primary" loading={busy} icon={<Plus className="h-4 w-4" />}>
        Créer le lien
      </Button>
    </form>
  );
}

export function Invites() {
  const { campaign } = useCampaignContext();
  const { data, loading, error } = useSubscription<WithId<Invite>[]>(`invites:${campaign.id}`, (ok, ko) =>
    subscribeInvites(campaign.id, ok, ko),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Lettres d’invitation"
        title="Invitations"
        description="Un lien fait entrer dans la campagne, pas encore en jeu : les joueurs patienteront en salle d’attente jusqu’à ce que tu lances la partie."
      />
      <NewInviteForm />
      {campaign.playerCount >= campaign.maxPlayers && (
        <p className=" border border-crimson-500/30 bg-crimson-500/10 px-4 py-2 text-sm text-crimson-500">
          La table est complète ({campaign.playerCount}/{campaign.maxPlayers}) : les nouveaux joueurs ne
          pourront pas rejoindre. Augmente la limite dans les paramètres.
        </p>
      )}
      {loading ? (
        <FullPageSpinner />
      ) : error ? (
        <EmptyState icon={<Link2 />} title="Erreur" description={errorMessage(error)} />
      ) : !data?.length ? (
        <EmptyState
          icon={<Link2 className="h-6 w-6" />}
          title="Aucune invitation"
          description="Crée un lien et partage-le à tes joueurs (Discord, SMS…)."
        />
      ) : (
        <div className="panel divide-y divide-night-700/60">
          {data.map((inv) => {
            const st = inviteState(inv);
            const [label, tone] = STATE_LABEL[st];
            return (
              <div key={inv.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-vellum-100">
                      {inv.label || ROLE_LABELS[inv.role]}
                    </span>
                    <Badge tone={tone}>{label}</Badge>
                    {inv.label && <Badge>{ROLE_LABELS[inv.role]}</Badge>}
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-vellum-400">
                    {inviteUrl(campaign.id, inv.id)}
                  </p>
                  <p className="mt-0.5 text-xs text-vellum-400">
                    {inv.uses} utilisation{inv.uses > 1 ? 's' : ''}
                    {inv.maxUses > 0 && ` / ${inv.maxUses}`} ·{' '}
                    {inv.expiresAt ? `expire le ${formatDate(inv.expiresAt)}` : 'sans expiration'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <CopyButton text={inviteUrl(campaign.id, inv.id)} />
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={inv.active ? 'Désactiver' : 'Réactiver'}
                    title={inv.active ? 'Désactiver' : 'Réactiver'}
                    onClick={() =>
                      setInviteActive(campaign.id, inv.id, !inv.active).catch((e) =>
                        toast.error(errorMessage(e)),
                      )
                    }
                  >
                    <Power className={inv.active ? 'h-4 w-4 text-verdigris-400' : 'h-4 w-4'} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Supprimer"
                    title="Supprimer"
                    onClick={() =>
                      deleteInvite(campaign.id, inv.id).catch((e) => toast.error(errorMessage(e)))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
