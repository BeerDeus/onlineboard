import { ChevronLeft, Hourglass, Play, Wrench } from 'lucide-react';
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
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full border border-gold-500/30 bg-gold-500/10 text-gold-400">
        <Hourglass className="h-7 w-7 animate-pulse" />
      </div>
      <div>
        <p className="text-xs tracking-[0.3em] text-gold-400/80 uppercase">Salle d’attente</p>
        <h1 className="mt-2 text-3xl text-ink-100">{campaign.session.title || campaign.name}</h1>
        {scheduledMs ? (
          <p className="mt-2 text-ink-400 first-letter:uppercase">{formatSessionDate(scheduledMs)}</p>
        ) : (
          <p className="mt-2 text-ink-400">Le MJ n’a pas encore fixé l’heure de début.</p>
        )}
      </div>
      {cd && !cd.past && <CountdownDisplay cd={cd} />}
      <p className="max-w-md text-sm text-ink-400">
        La table s’ouvrira automatiquement dès que le MJ lancera la partie. Reste sur cette page !
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {members.map((m) => (
          <div key={m.id} className="flex flex-col items-center gap-1">
            <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={44} />
            <span className="max-w-20 truncate text-xs text-ink-400">{m.displayName}</span>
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
        <div className="flex flex-col gap-3 rounded-lg border border-arcane-400/30 bg-arcane-400/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-arcane-400">
            <Wrench className="h-4 w-4" /> Mode préparation : les joueurs sont en salle d’attente et ne voient
            rien.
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
      <div className="surface flex min-h-[60vh] flex-col items-center justify-center gap-3 p-8 text-center">
        <h2 className="text-2xl text-gold-300">La table de jeu</h2>
        <p className="max-w-md text-sm text-ink-400">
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
        className="inline-flex w-fit items-center gap-1 text-sm text-ink-400 hover:text-ink-100"
      >
        <ChevronLeft className="h-4 w-4" /> Retour à la campagne
      </Link>
      {open ? <TableStage /> : <WaitingRoom />}
    </div>
  );
}
