import { CalendarClock, Play, Square } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { endSession, scheduleSession, startSession } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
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
  const current = campaign.session.scheduledAt?.toMillis();
  const [title, setTitle] = useState(campaign.session.title);
  const [when, setWhen] = useState(() => toLocalInput(current ?? nextEvening()));
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await scheduleSession(campaign.id, title, when ? new Date(when) : null);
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
  const tableUrl = `/app/c/${campaign.id}/table`;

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
    <section className="surface relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-gold-500/10 blur-3xl" />
      {status === 'live' ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-moss-400 opacity-60" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-moss-400" />
            </span>
            <div>
              <p className="text-xs tracking-widest text-moss-400 uppercase">Partie en cours</p>
              <h2 className="text-lg text-ink-100">{session.title || 'Session sans titre'}</h2>
            </div>
          </div>
          <div className="flex gap-2">
            <Link to={tableUrl}>
              <Button variant="primary" icon={<Play className="h-4 w-4" />}>
                Rejoindre la table
              </Button>
            </Link>
            {isGM && (
              <Button variant="danger" icon={<Square className="h-4 w-4" />} onClick={() => setEnding(true)}>
                Terminer
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs tracking-widest text-gold-400/80 uppercase">Prochaine session</p>
            {scheduledMs ? (
              <>
                <h2 className="text-lg text-ink-100">{session.title || 'Session sans titre'}</h2>
                <p className="text-sm text-ink-400 first-letter:uppercase">
                  {formatSessionDate(scheduledMs)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-400">
                {isGM ? 'Aucune session planifiée.' : 'Le MJ n’a pas encore fixé de date.'}
              </p>
            )}
          </div>
          {cd && !cd.past && <CountdownDisplay cd={cd} />}
          {cd?.past && !isGM && <p className="text-sm text-gold-300">Le MJ va bientôt lancer la partie…</p>}
          {isGM && (
            <div className="flex flex-wrap gap-2">
              <Button icon={<CalendarClock className="h-4 w-4" />} onClick={() => setScheduling(true)}>
                {scheduledMs ? 'Modifier' : 'Planifier'}
              </Button>
              <Button variant="primary" icon={<Play className="h-4 w-4" />} loading={busy} onClick={launch}>
                Lancer la partie
              </Button>
            </div>
          )}
        </div>
      )}
      {scheduling && <ScheduleDialog open={scheduling} onOpenChange={setScheduling} />}
      <ConfirmDialog
        open={ending}
        onOpenChange={setEnding}
        title="Terminer la session ?"
        description="La table se referme pour les joueurs jusqu’au prochain lancement."
        confirmLabel="Terminer la session"
        danger
        onConfirm={async () => {
          try {
            await endSession(campaign.id);
            toast.success('Session terminée.');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </section>
  );
}
