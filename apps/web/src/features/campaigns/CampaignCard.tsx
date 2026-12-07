import { CAMPAIGN_STATUS_LABELS, type Campaign, SYSTEM_TEMPLATES, type WithId } from '@onlineboard/shared';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { hueFrom, initials, relativeTime } from '@/lib/format';
import { STATUS_TONE } from '@/lib/tones';
import { Badge } from '@/ui/Badge';

export function CampaignCover({
  campaign,
  className,
}: {
  campaign: Pick<Campaign, 'name' | 'coverUrl'>;
  className?: string;
}) {
  if (campaign.coverUrl) {
    return <img src={campaign.coverUrl} alt="" className={cn('engraved object-cover', className)} />;
  }
  const h = hueFrom(campaign.name);
  return (
    <div
      className={cn('hatch relative flex items-center justify-center overflow-hidden', className)}
      style={{ background: `linear-gradient(160deg, hsl(${h} 22% 16%), hsl(${(h + 30) % 360} 18% 8%))` }}
    >
      <span className="font-display text-6xl text-vellum-50/15 italic">{initials(campaign.name)}</span>
    </div>
  );
}

export function CampaignCard({
  campaign,
  uid,
  index,
}: {
  campaign: WithId<Campaign>;
  uid: string;
  index: number;
}) {
  const isOwner = campaign.ownerId === uid;
  return (
    <Link
      to={`/app/c/${campaign.id}`}
      className="group panel panel-hover animate-rise flex flex-col [--cut:18px]"
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      <div className="relative m-1.5 mb-0 overflow-hidden">
        <CampaignCover
          campaign={campaign}
          className="h-36 w-full transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-night-900 to-transparent" />
        <span className="absolute top-3 right-3">
          <Badge tone={STATUS_TONE[campaign.status]} tilt>
            {CAMPAIGN_STATUS_LABELS[campaign.status]}
          </Badge>
        </span>
        {campaign.status === 'live' && (
          <span className="absolute top-3 left-3 h-2.5 w-2.5 animate-pulse bg-verdigris-400 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 px-5 pt-3 pb-5">
        <p className="label-mono text-[10px]">{isOwner ? 'Maître du jeu' : 'Joueur'}</p>
        <h3 className="line-clamp-2 text-xl leading-tight text-vellum-50 transition-colors group-hover:text-wax-300">
          {campaign.name}
        </h3>
        {campaign.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-vellum-400">{campaign.description}</p>
        )}
        <div className="mt-auto flex items-center gap-3 border-t border-dashed border-night-700 pt-3 font-mono text-[11px] text-vellum-400">
          <span>
            {String(campaign.playerCount).padStart(2, '0')}/{String(campaign.maxPlayers).padStart(2, '0')} PJ
          </span>
          <span className="text-night-600">◆</span>
          <span className="truncate">{SYSTEM_TEMPLATES[campaign.system.template].label}</span>
          <span className="ml-auto whitespace-nowrap">{relativeTime(campaign.updatedAt)}</span>
        </div>
      </div>
    </Link>
  );
}
