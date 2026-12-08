import { CAMPAIGN_STATUS_LABELS, ROLE_LABELS } from '@onlineboard/shared';
import { ChevronLeft, Play, ShieldAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router';
import { useCurrentUser } from '@/features/auth/store';
import { CampaignCover } from '@/features/campaigns/CampaignCard';
import {
  CampaignContext,
  isGMRole,
  useCampaign,
  useCampaignContext,
  useMembers,
} from '@/features/campaigns/hooks';
import { useSessions } from '@/features/sessions/hooks';
import { SessionBanner } from '@/features/sessions/SessionWidgets';
import { errorMessage } from '@/lib/errors';
import { STATUS_TONE } from '@/lib/tones';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { FullPageSpinner } from '@/ui/Spinner';
import { RailNav } from '@/ui/Tabs';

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

/** Rail lateral (couverture, identite, navigation numerotee) + contenu. */
export function CampaignHub() {
  const ctx = useCampaignContext();
  const { campaign: c, isGM } = ctx;
  const base = `/app/c/${c.id}`;
  const cta = c.status === 'live' ? 'Rejoindre la table' : isGM ? 'Préparer la table' : 'Salle d’attente';

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] xl:gap-12">
      <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
        <Link
          to="/app"
          className="label-mono inline-flex w-fit items-center gap-1.5 transition-colors hover:text-vellum-100"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Carnet de campagnes
        </Link>
        <div className="panel panel-ornate p-1.5 [--cut:18px]">
          <div className="relative">
            <CampaignCover campaign={c} className="aspect-[16/7] w-full lg:aspect-[4/3]" />
            <span className="absolute right-2 bottom-2">
              <Badge tone={STATUS_TONE[c.status]} tilt>
                {CAMPAIGN_STATUS_LABELS[c.status]}
              </Badge>
            </span>
          </div>
          <div className="flex flex-col gap-3 px-3 pt-4 pb-3">
            <p className="label-mono text-[10px]">{ROLE_LABELS[ctx.me.role]}</p>
            <h1 className="text-[1.7rem] leading-[1.05] text-vellum-50">{c.name}</h1>
            <div className="flex items-center gap-2">
              <div className="flex -space-x-1.5">
                {ctx.members.slice(0, 7).map((m) => (
                  <Avatar key={m.id} name={m.displayName} src={m.photoURL} color={m.color} size={28} />
                ))}
              </div>
              <span className="font-mono text-[11px] text-vellum-400">
                {String(c.playerCount).padStart(2, '0')}/{String(c.maxPlayers).padStart(2, '0')} PJ
              </span>
            </div>
            <Link to={`/play/${c.id}`} className="mt-1">
              <Button variant="primary" className="w-full" icon={<Play className="h-4 w-4" />}>
                {cta}
              </Button>
            </Link>
          </div>
        </div>
        <RailNav
          items={[
            { to: base, label: 'Aperçu', end: true },
            { to: `${base}/characters`, label: 'Personnages' },
            { to: `${base}/journal`, label: 'Journal' },
            { to: `${base}/chronicles`, label: 'Chroniques' },
            { to: `${base}/scenario`, label: 'Scénario', hidden: !isGM },
            { to: `${base}/automation`, label: 'Automatisation', hidden: !isGM },
            { to: `${base}/items`, label: 'Objets', hidden: !isGM },
            { to: `${base}/tables`, label: 'Tables & paquets', hidden: !isGM },
            { to: `${base}/rules`, label: 'Règles', hidden: !isGM },
            { to: `${base}/library`, label: 'Bibliothèque', hidden: !isGM },
            { to: `${base}/members`, label: 'Membres', meta: String(ctx.members.length).padStart(2, '0') },
            { to: `${base}/invites`, label: 'Invitations', hidden: !isGM },
            { to: `${base}/settings`, label: 'Paramètres', hidden: !isGM },
          ]}
        />
      </aside>
      <section className="min-w-0 animate-rise">
        <HubBanner />
        <Outlet />
      </section>
    </div>
  );
}

/** Rappel de la prochaine session, en tête de chaque page du hub. */
function HubBanner() {
  const { campaign } = useCampaignContext();
  const user = useCurrentUser();
  const sessions = useSessions(campaign.id);
  // La page Chroniques affiche deja le planning complet
  if (useLocation().pathname.endsWith('/chronicles')) return null;
  return <SessionBanner campaign={campaign} sessions={sessions.data ?? []} uid={user.uid} />;
}
