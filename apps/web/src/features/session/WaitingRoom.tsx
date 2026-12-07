import { useCampaignContext } from '@/features/campaigns/hooks';
import { Avatar } from '@/ui/Avatar';
import { CountdownDisplay } from './CountdownDisplay';
import { formatSessionDate, useCountdown } from './useCountdown';

/** Salle d'attente : affichee aux joueurs tant que le MJ n'a pas lance la partie. */
export function WaitingRoom() {
  const { campaign, members } = useCampaignContext();
  const scheduledMs = campaign.session.scheduledAt?.toMillis() ?? null;
  const cd = useCountdown(scheduledMs);
  return (
    <div className="relative flex min-h-[70vh] flex-col items-center justify-center gap-10 py-10 text-center">
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 400 400"
          aria-hidden="true"
          className="h-[34rem] w-[34rem] animate-spin opacity-[0.07] [animation-duration:120s]"
        >
          <circle cx="200" cy="200" r="190" fill="none" stroke="#ebe2cd" strokeDasharray="2 10" />
          <circle cx="200" cy="200" r="150" fill="none" stroke="#ebe2cd" />
          <path d="M200 10 215 185 390 200 215 215 200 390 185 215 10 200 185 185Z" fill="#ebe2cd" />
        </svg>
      </div>
      <div className="relative">
        <p className="label-mono text-wax-400">Salle d’attente — {campaign.name}</p>
        <h1 className="mx-auto mt-4 max-w-3xl text-5xl leading-[1.02] text-vellum-50 sm:text-6xl">
          {campaign.session.title || 'La prochaine session'}
        </h1>
        <p className="mt-4 text-lg text-vellum-300 first-letter:uppercase">
          {scheduledMs ? formatSessionDate(scheduledMs) : 'Le MJ n’a pas encore fixé l’heure de début.'}
        </p>
      </div>
      {cd && !cd.past ? (
        <div className="relative">
          <CountdownDisplay cd={cd} size="xl" />
        </div>
      ) : (
        <p className="relative font-display text-2xl text-wax-300 italic">Le rideau va bientôt se lever…</p>
      )}
      <p className="relative max-w-md text-sm text-vellum-400">
        La table s’ouvrira d’elle-même dès que le MJ lancera la partie. Garde cette page ouverte.
      </p>
      <div className="relative flex flex-wrap justify-center gap-5">
        {members.map((m) => (
          <div key={m.id} className="flex flex-col items-center gap-2">
            <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={52} />
            <span className="label-mono max-w-24 truncate text-[10px]">{m.displayName}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
