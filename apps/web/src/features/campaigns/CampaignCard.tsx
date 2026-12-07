import { CAMPAIGN_STATUS_LABELS, type Campaign, type WithId } from '@onlineboard/shared';
import { Crown, Users } from 'lucide-react';
import { Link } from 'react-router';
import { hueFrom, initials, relativeTime } from '@/lib/format';
import { Badge } from '@/ui/Badge';

export function CampaignCover({
  campaign,
  className,
}: {
  campaign: Pick<Campaign, 'name' | 'coverUrl'>;
  className?: string;
}) {
  if (campaign.coverUrl) {
    return <img src={campaign.coverUrl} alt="" className={`object-cover ${className ?? ''}`} />;
  }
  const h = hueFrom(campaign.name);
  return (
    <div
      className={`flex items-center justify-center ${className ?? ''}`}
      style={{
        background: `radial-gradient(circle at 30% 20%, hsl(${h} 50% 28%), hsl(${(h + 40) % 360} 40% 10%) 70%)`,
      }}
    >
      <span className="font-display text-4xl font-bold text-white/25">{initials(campaign.name)}</span>
    </div>
  );
}

export function CampaignCard({ campaign, uid }: { campaign: WithId<Campaign>; uid: string }) {
  const isOwner = campaign.ownerId === uid;
  return (
    <Link
      to={`/app/c/${campaign.id}`}
      className="group surface flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:border-gold-500/40 hover:shadow-[var(--shadow-glow)]"
    >
      <div className="relative">
        <CampaignCover campaign={campaign} className="h-32 w-full" />
        <div className="absolute top-2 left-2 flex gap-1.5">
          {isOwner && (
            <Badge tone="gold">
              <Crown className="h-3 w-3" /> MJ
            </Badge>
          )}
          <Badge
            tone={campaign.status === 'live' ? 'moss' : campaign.status === 'archived' ? 'neutral' : 'arcane'}
          >
            {CAMPAIGN_STATUS_LABELS[campaign.status]}
          </Badge>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-1 text-base text-ink-100 group-hover:text-gold-300">{campaign.name}</h3>
        {campaign.description && <p className="line-clamp-2 text-sm text-ink-400">{campaign.description}</p>}
        <div className="mt-auto flex items-center justify-between pt-2 text-xs text-ink-400">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> {campaign.playerCount}/{campaign.maxPlayers} joueurs
          </span>
          <span>{relativeTime(campaign.updatedAt)}</span>
        </div>
      </div>
    </Link>
  );
}
