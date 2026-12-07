import { CAMPAIGN_STATUS_LABELS, ROLE_LABELS } from '@onlineboard/shared';
import { ChevronLeft, Play, ShieldAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import { useCurrentUser } from '@/features/auth/store';
import { CampaignCover } from '@/features/campaigns/CampaignCard';
import {
  CampaignContext,
  isGMRole,
  useCampaign,
  useCampaignContext,
  useMembers,
} from '@/features/campaigns/hooks';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { FullPageSpinner } from '@/ui/Spinner';
import { TabLinks } from '@/ui/Tabs';

export function CampaignLayout() {
  const { cid } = useParams();
  const user = useCurrentUser();
  const campaign = useCampaign(cid);
  const members = useMembers(campaign.data ? cid : undefined);

  const ctx = useMemo(() => {
    if (!campaign.data || !members.data) return null;
    const me = members.data.find((m) => m.id === user.uid);
    if (!me) return null;
    return {
      campaign: campaign.data,
      members: members.data,
      me,
      isGM: isGMRole(me.role),
      isOwner: campaign.data.ownerId === user.uid,
    };
  }, [campaign.data, members.data, user.uid]);

  if (campaign.loading || (campaign.data && members.loading)) return <FullPageSpinner />;
  if (campaign.error || !campaign.data || members.error || !ctx) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Campagne inaccessible"
        description={
          campaign.error || members.error
            ? errorMessage(campaign.error ?? members.error)
            : 'Elle n’existe pas ou tu n’en fais pas partie.'
        }
        action={
          <Link to="/app">
            <Button>Retour</Button>
          </Link>
        }
      />
    );
  }

  return (
    <CampaignContext.Provider value={ctx}>
      <Outlet />
    </CampaignContext.Provider>
  );
}

/** En-tete + onglets de la campagne. */
export function CampaignHub() {
  const ctx = useCampaignContext();
  const { campaign: c, isGM } = ctx;
  const base = `/app/c/${c.id}`;

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/app"
        className="inline-flex w-fit items-center gap-1 text-sm text-ink-400 hover:text-ink-100"
      >
        <ChevronLeft className="h-4 w-4" /> Mes campagnes
      </Link>

      <section className="surface overflow-hidden">
        <div className="relative">
          <CampaignCover campaign={c} className="h-40 w-full sm:h-52" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />
          <div className="absolute right-0 bottom-0 left-0 flex flex-col gap-3 p-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <Badge tone={c.status === 'live' ? 'moss' : c.status === 'archived' ? 'neutral' : 'arcane'}>
                  {CAMPAIGN_STATUS_LABELS[c.status]}
                </Badge>
                <Badge tone={isGM ? 'gold' : 'neutral'}>{ROLE_LABELS[ctx.me.role]}</Badge>
              </div>
              <h1 className="text-2xl text-ink-100 sm:text-3xl">{c.name}</h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {ctx.members.slice(0, 6).map((m) => (
                  <Avatar key={m.id} name={m.displayName} src={m.photoURL} color={m.color} size={30} />
                ))}
              </div>
              <Link to={`${base}/table`}>
                <Button variant="primary" icon={<Play className="h-4 w-4" />}>
                  {c.status === 'live'
                    ? 'Rejoindre la table'
                    : isGM
                      ? 'Préparer la table'
                      : 'Salle d’attente'}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <TabLinks
        tabs={[
          { to: base, label: 'Aperçu', end: true },
          { to: `${base}/library`, label: 'Bibliothèque', hidden: !isGM },
          { to: `${base}/members`, label: `Membres (${ctx.members.length})` },
          { to: `${base}/invites`, label: 'Invitations', hidden: !isGM },
          { to: `${base}/settings`, label: 'Paramètres', hidden: !isGM },
        ]}
      />
      <Outlet />
    </div>
  );
}
