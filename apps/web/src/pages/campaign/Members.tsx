import { type Member, ROLE_LABELS, type Role, type WithId } from '@onlineboard/shared';
import { Crown, DoorOpen, Eye, MoreVertical, Shield, UserMinus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { changeMemberRole, removeMember } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { errorMessage } from '@/lib/errors';
import { relativeTime } from '@/lib/format';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/Menu';

const ROLE_ICON: Record<Role, typeof Crown> = { gm: Crown, cogm: Shield, player: UserRound, spectator: Eye };
const ROLE_TONE = { gm: 'gold', cogm: 'arcane', player: 'moss', spectator: 'neutral' } as const;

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
