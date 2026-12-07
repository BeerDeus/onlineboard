import { ChevronLeft, Play, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { startSession } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { CountdownDisplay } from '@/features/session/CountdownDisplay';
import { formatSessionDate, useCountdown } from '@/features/session/useCountdown';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';

/** Salle d'attente : affichee aux joueurs tant que le MJ n'a pas lance la partie. */
function WaitingRoom() {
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

/** Espace de jeu (le plateau temps reel arrive en phase 2). */
function TableStage() {
  const { campaign, isGM } = useCampaignContext();
  const [busy, setBusy] = useState(false);
  const prep = campaign.status !== 'live';
  return (
    <div className="flex flex-col gap-4">
      {prep && isGM && (
        <div className="hatch flex flex-col gap-3 border border-lapis-400/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-lapis-400">
            <Wrench className="h-4 w-4" /> Mode préparation — les joueurs attendent en salle d’attente et ne
            voient rien.
          </p>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            icon={<Play className="h-4 w-4" />}
            onClick={async () => {
              setBusy(true);
              try {
                await startSession(campaign.id, campaign.session);
                toast.success('La partie est lancée !');
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Lancer la partie
          </Button>
        </div>
      )}
      <div className="panel panel-ornate flex min-h-[65vh] flex-col items-center justify-center gap-4 p-8 text-center [--cut:28px]">
        <p className="label-mono">Plateau — bientôt</p>
        <h2 className="text-4xl text-vellum-50">La table de jeu</h2>
        <p className="max-w-md text-sm text-vellum-400">
          Le plateau temps réel (cartes, tokens, dés, chat) arrive en phase 2. La mécanique de session (salle
          d’attente, lancement par le MJ) est déjà active.
        </p>
      </div>
    </div>
  );
}

export function Table() {
  const { campaign, isGM } = useCampaignContext();
  const open = campaign.status === 'live' || isGM;
  return (
    <div className="flex flex-col gap-4">
      <Link
        to={`/app/c/${campaign.id}`}
        className="label-mono inline-flex w-fit items-center gap-1.5 transition-colors hover:text-vellum-100"
      >
        <ChevronLeft className="h-4 w-4" /> Retour à la campagne
      </Link>
      {open ? <TableStage /> : <WaitingRoom />}
    </div>
  );
}
