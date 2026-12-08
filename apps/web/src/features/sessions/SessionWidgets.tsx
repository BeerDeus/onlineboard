import { reminderLevel } from '@onlineboard/engine';
import {
  AVAILABILITY_LABELS,
  type Availability,
  type Campaign,
  type GameSession,
  type Member,
  type WithId,
} from '@onlineboard/shared';
import { BellRing, CalendarPlus } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { atOf, downloadIcs, findNext, setAvailability } from './api';

export const AVAIL_STYLE: Record<Availability, string> = {
  yes: 'border-verdigris-400/60 bg-verdigris-400/10 text-verdigris-300',
  maybe: 'border-ochre-400/60 bg-ochre-400/10 text-ochre-400',
  no: 'border-crimson-500/60 bg-crimson-500/10 text-crimson-500',
};

export function formatLongDate(ms: number): string {
  return new Date(ms).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** « dans 3 jours », « dans 2 h », « maintenant ». */
export function relativeTo(ms: number, now = Date.now()): string {
  const d = ms - now;
  if (d <= 0) return 'maintenant';
  const h = d / 3600_000;
  if (h < 1) return `dans ${Math.max(1, Math.round(d / 60000))} min`;
  if (h < 24) return `dans ${Math.round(h)} h`;
  const days = Math.round(h / 24);
  return `dans ${days} jour${days > 1 ? 's' : ''}`;
}

/** Boutons Présent / Peut-être / Absent pour sa propre disponibilité. */
export function AvailabilityPicker({
  cid,
  session,
  uid,
  compact,
}: {
  cid: string;
  session: WithId<GameSession>;
  uid: string;
  compact?: boolean;
}) {
  const mine = session.availability[uid] ?? null;
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className={compact ? 'sr-only' : 'label-mono mb-1.5 w-full'}>Ma disponibilité</legend>
      {(Object.keys(AVAILABILITY_LABELS) as Availability[]).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={mine === v}
          onClick={() =>
            setAvailability(cid, session.id, uid, mine === v ? null : v).catch((e) =>
              toast.error(errorMessage(e)),
            )
          }
          className={cn(
            'cursor-pointer border px-2.5 py-1 text-xs transition-colors',
            mine === v ? AVAIL_STYLE[v] : 'border-night-600 text-vellum-300 hover:border-vellum-400',
          )}
        >
          {AVAILABILITY_LABELS[v]}
        </button>
      ))}
    </fieldset>
  );
}

/** Pastilles de disponibilité des membres. */
export function AvailabilityList({ session, members }: { session: GameSession; members: WithId<Member>[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Disponibilités">
      {members.map((m) => {
        const v = session.availability[m.id];
        return (
          <li
            key={m.id}
            className={cn(
              'border px-2 py-0.5 text-xs',
              v ? AVAIL_STYLE[v] : 'border-night-600 border-dashed text-vellum-400',
            )}
          >
            {v ? `${m.displayName} · ${AVAILABILITY_LABELS[v]}` : m.displayName}
            {!v && <span className="sr-only"> : sans réponse</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Rappel in-app de la prochaine session (hub de campagne). */
export function SessionBanner({
  campaign,
  sessions,
  uid,
}: {
  campaign: WithId<Campaign>;
  sessions: WithId<GameSession>[];
  uid: string;
}) {
  const next = findNext(sessions);
  const at = next ? atOf(next) : null;
  const level = reminderLevel(Date.now(), at);
  if (!next || at == null || !level || campaign.status === 'live') return null;
  const urgent = level === 'soon' || level === 'now';
  return (
    <section
      aria-label="Prochaine session"
      className={cn(
        'mb-6 flex flex-col gap-3 border px-5 py-4 sm:flex-row sm:items-center sm:justify-between',
        urgent ? 'border-wax-400/70 bg-wax-500/10' : 'border-night-600 bg-night-900/70',
      )}
    >
      <div className="flex items-start gap-3">
        <BellRing className={cn('mt-0.5 h-5 w-5 shrink-0', urgent ? 'text-wax-400' : 'text-ochre-400')} />
        <div>
          <p className="text-vellum-50">
            {level === 'now' ? 'La session devrait commencer' : 'Prochaine session'}{' '}
            <span className="text-wax-300">{relativeTo(at)}</span>
            {next.title && <> — {next.title}</>}
          </p>
          <p className="text-sm text-vellum-400 first-letter:uppercase">{formatLongDate(at)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <AvailabilityPicker cid={campaign.id} session={next} uid={uid} compact />
        <Button
          size="sm"
          variant="ghost"
          icon={<CalendarPlus className="h-3.5 w-3.5" />}
          onClick={() => downloadIcs(campaign, next)}
        >
          Agenda
        </Button>
        <Link
          to={`/app/c/${campaign.id}/chronicles`}
          className="text-sm text-wax-300 underline-offset-4 hover:underline"
        >
          Chroniques
        </Link>
      </div>
    </section>
  );
}
