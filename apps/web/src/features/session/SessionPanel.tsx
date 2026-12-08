import { CalendarClock, Play, Square } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { startSession } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useActors } from '@/features/characters/hooks';
import { useSystem } from '@/features/rules/hooks';
import { planNext } from '@/features/sessions/api';
import { EndSessionDialog } from '@/features/sessions/EndSessionDialog';
import { useSessions } from '@/features/sessions/hooks';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input } from '@/ui/Field';
import { CountdownDisplay } from './CountdownDisplay';
import { formatSessionDate, useCountdown } from './useCountdown';

/** Valeur pour <input type="datetime-local"> en heure locale. */
function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function ScheduleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { campaign } = useCampaignContext();
  const user = useCurrentUser();
  const sessions = useSessions(campaign.id);
  const current = campaign.session.scheduledAt?.toMillis();
  const [title, setTitle] = useState(campaign.session.title);
  const [when, setWhen] = useState(() => toLocalInput(current ?? nextEvening()));
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      // La prochaine session planifiée (page Chroniques) suit, et recale le compte à rebours
      await planNext(campaign, user.uid, sessions.data ?? [], {
        title,
        at: new Date(when),
        durationMin: 180,
      });
      toast.success('Session planifiée.');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Planifier la prochaine session">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Titre (optionnel)">
          {(id) => (
            <Input
              id={id}
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Session 1 — L’arrivée à Valcendre"
            />
          )}
        </Field>
        <Field
          label="Début prévu"
          hint="Les joueurs verront un compte à rebours. C’est toi qui lances la partie."
        >
          {(id) => (
            <Input
              id={id}
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              required
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function nextEvening(): number {
  const d = new Date();
  d.setHours(20, 30, 0, 0);
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function SessionPanel() {
  const { campaign, isGM } = useCampaignContext();
  const { session, status } = campaign;
  const scheduledMs = session.scheduledAt?.toMillis() ?? null;
  const cd = useCountdown(status === 'live' ? null : scheduledMs);
  const [scheduling, setScheduling] = useState(false);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const tableUrl = `/play/${campaign.id}`;

  if (status === 'archived') return null;

  async function launch() {
    setBusy(true);
    try {
      await startSession(campaign.id, session);
      toast.success('La partie est lancée ! Les joueurs entrent à la table.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel panel-ornate relative overflow-hidden [--cut:24px]">
      {status === 'live' ? (
        <div className="flex flex-col gap-6 p-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="label-mono flex items-center gap-2 text-verdigris-400">
              <span className="h-2 w-2 animate-pulse bg-verdigris-400 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
              Partie en cours
            </p>
            <h2 className="mt-2 text-3xl text-vellum-50">{session.title || 'Session sans titre'}</h2>
          </div>
          <div className="flex gap-2">
            <Link to={tableUrl}>
              <Button variant="primary" size="lg" icon={<Play className="h-4 w-4" />}>
                Rejoindre la table
              </Button>
            </Link>
            {isGM && (
              <Button
                variant="danger"
                size="lg"
                icon={<Square className="h-4 w-4" />}
                onClick={() => setEnding(true)}
              >
                Terminer
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-5 p-7">
            <div>
              <p className="label-mono text-wax-400">Prochaine session</p>
              {scheduledMs ? (
                <>
                  <h2 className="mt-2 text-3xl text-vellum-50">{session.title || 'Session sans titre'}</h2>
                  <p className="mt-1 text-vellum-300 first-letter:uppercase">
                    {formatSessionDate(scheduledMs)}
                  </p>
                </>
              ) : (
                <h2 className="mt-2 text-3xl text-vellum-400 italic">
                  {isGM ? 'Aucune date fixée' : 'Le MJ n’a pas encore fixé de date'}
                </h2>
              )}
            </div>
            {isGM && (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" icon={<Play className="h-4 w-4" />} loading={busy} onClick={launch}>
                  Lancer la partie
                </Button>
                <Button icon={<CalendarClock className="h-4 w-4" />} onClick={() => setScheduling(true)}>
                  {scheduledMs ? 'Modifier la date' : 'Planifier'}
                </Button>
              </div>
            )}
            {!isGM && (
              <p className="text-sm text-vellum-400">
                {cd?.past
                  ? 'L’heure est venue : le MJ va lancer la partie d’un instant à l’autre.'
                  : 'Tu entreras à la table quand le MJ lancera la partie.'}
              </p>
            )}
          </div>
          {cd && !cd.past && (
            <div className="flex items-center justify-center border-t border-dashed border-night-600 px-8 py-6 md:border-t-0 md:border-l">
              <CountdownDisplay cd={cd} />
            </div>
          )}
        </div>
      )}
      {scheduling && <ScheduleDialog open={scheduling} onOpenChange={setScheduling} />}
      {isGM && ending && <HubEndSession onOpenChange={setEnding} />}
    </section>
  );
}

function HubEndSession({ onOpenChange }: { onOpenChange: (o: boolean) => void }) {
  const { campaign, members } = useCampaignContext();
  const user = useCurrentUser();
  const sessions = useSessions(campaign.id);
  const actors = useActors(campaign.id, user.uid, true);
  const system = useSystem(campaign.id);
  return (
    <EndSessionDialog
      open
      onOpenChange={onOpenChange}
      campaign={campaign}
      members={members}
      sessions={sessions.data ?? []}
      actors={actors.data ?? []}
      system={system.data ?? null}
      uid={user.uid}
    />
  );
}
