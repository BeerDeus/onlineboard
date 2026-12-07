import { type Member, ROLE_LABELS, type Role, type WithId } from '@onlineboard/shared';
import { Crown, DoorOpen, Eye, MoreVertical, Shield, UserMinus, UserRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  changeMemberRole,
  MEMBER_COLORS,
  removeMember,
  updateMyMemberProfile,
} from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { relativeTime } from '@/lib/format';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Input } from '@/ui/Field';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/Menu';

const ROLE_ICON: Record<Role, typeof Crown> = { gm: Crown, cogm: Shield, player: UserRound, spectator: Eye };
const ROLE_TONE = { gm: 'gold', cogm: 'arcane', player: 'moss', spectator: 'neutral' } as const;

function MyProfileCard() {
  const { campaign, me } = useCampaignContext();
  const [name, setName] = useState(me.displayName);
  const [color, setColor] = useState(me.color);
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== me.displayName || color !== me.color;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await updateMyMemberProfile(campaign.id, me.id, { displayName: name.trim(), color });
      toast.success('Présentation mise à jour.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="surface flex flex-col gap-4 p-4 sm:flex-row sm:items-end">
      <Avatar name={name || me.displayName} src={me.photoURL} color={color} size={44} />
      <div className="flex flex-1 flex-col gap-1.5">
        <label htmlFor="my-table-name" className="text-xs tracking-wide text-ink-300 uppercase">
          Mon nom à cette table
        </label>
        <Input id="my-table-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs tracking-wide text-ink-300 uppercase">Couleur</legend>
        <div className="flex flex-wrap gap-1.5">
          {MEMBER_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Couleur ${c}`}
              aria-pressed={color === c}
              className={cn(
                'h-7 w-7 rounded-full border-2 transition-transform hover:scale-110',
                color === c ? 'border-white' : 'border-transparent',
              )}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
      <Button type="submit" variant="primary" loading={busy} disabled={!dirty || !name.trim()}>
        Enregistrer
      </Button>
    </form>
  );
}

export function Members() {
  const { campaign, members, me, isGM, isOwner } = useCampaignContext();
  const navigate = useNavigate();
  const [kick, setKick] = useState<WithId<Member> | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function setRole(m: WithId<Member>, to: Role) {
    if (to === 'player' && m.role !== 'player' && campaign.playerCount >= campaign.maxPlayers) {
      toast.error('Nombre maximum de joueurs atteint. Augmente-le dans les paramètres.');
      return;
    }
    try {
      await changeMemberRole(campaign.id, m.id, m.role, to);
      toast.success(`${m.displayName} est maintenant ${ROLE_LABELS[to].toLowerCase()}.`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <MyProfileCard />
      <div className="surface divide-y divide-ink-700/60">
        {members.map((m) => {
          const Icon = ROLE_ICON[m.role];
          const isOwnerRow = m.id === campaign.ownerId;
          const canManage = isGM && !isOwnerRow && m.id !== me.id;
          return (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={38} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-100">
                  {m.displayName} {m.id === me.id && <span className="text-ink-400">(toi)</span>}
                </p>
                <p className="text-xs text-ink-400">A rejoint {relativeTime(m.joinedAt)}</p>
              </div>
              <Badge tone={ROLE_TONE[m.role]}>
                <Icon className="h-3 w-3" /> {ROLE_LABELS[m.role]}
              </Badge>
              {canManage && (
                <Menu>
                  <MenuTrigger asChild>
                    <Button size="icon" variant="ghost" aria-label={`Gérer ${m.displayName}`}>
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuLabel>Changer le rôle</MenuLabel>
                    {(['cogm', 'player', 'spectator'] as const).map((r) => (
                      <MenuItem
                        key={r}
                        disabled={m.role === r || (r === 'cogm' && !isOwner)}
                        icon={(() => {
                          const I = ROLE_ICON[r];
                          return <I />;
                        })()}
                        onSelect={() => setRole(m, r)}
                      >
                        {ROLE_LABELS[r]}
                      </MenuItem>
                    ))}
                    <MenuSeparator />
                    <MenuItem danger icon={<UserMinus />} onSelect={() => setKick(m)}>
                      Exclure de la campagne
                    </MenuItem>
                  </MenuContent>
                </Menu>
              )}
            </div>
          );
        })}
      </div>

      {!isOwner && (
        <div>
          <Button variant="danger" icon={<DoorOpen className="h-4 w-4" />} onClick={() => setLeaving(true)}>
            Quitter la campagne
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={!!kick}
        onOpenChange={(o) => !o && setKick(null)}
        title={`Exclure ${kick?.displayName ?? ''} ?`}
        description="Ce membre perdra l’accès à la campagne. Il pourra revenir avec une nouvelle invitation."
        confirmLabel="Exclure"
        danger
        onConfirm={async () => {
          if (!kick) return;
          try {
            await removeMember(campaign.id, kick.id, kick.role);
            toast.success('Membre exclu.');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Quitter la campagne ?"
        description="Tu n’y auras plus accès sans nouvelle invitation."
        confirmLabel="Quitter"
        danger
        onConfirm={async () => {
          try {
            await removeMember(campaign.id, me.id, me.role);
            toast.success('Tu as quitté la campagne.');
            navigate('/app');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </div>
  );
}
