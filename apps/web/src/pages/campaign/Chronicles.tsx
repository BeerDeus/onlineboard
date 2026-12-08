import type { GameSession, WithId } from '@onlineboard/shared';
import { CalendarPlus, CalendarX, Pencil, Plus, ScrollText, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { RichText } from '@/features/journal/RichText';
import {
  atOf,
  cancelSession,
  deleteSession,
  downloadIcs,
  planSession,
  updateSummary,
} from '@/features/sessions/api';
import { useSessions } from '@/features/sessions/hooks';
import {
  AvailabilityList,
  AvailabilityPicker,
  formatLongDate,
  relativeTo,
} from '@/features/sessions/SessionWidgets';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { EmptyState } from '@/ui/EmptyState';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}
function nextEvening(): number {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(20, 0, 0, 0);
  return d.getTime();
}

function PlanDialog({
  open,
  onOpenChange,
  sessions,
  editing,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sessions: WithId<GameSession>[];
  editing: WithId<GameSession> | null;
}) {
  const { campaign } = useCampaignContext();
  const user = useCurrentUser();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [when, setWhen] = useState(() => toLocalInput((editing && atOf(editing)) || nextEvening()));
  const [duration, setDuration] = useState(String(editing?.durationMin || 180));
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await planSession(
        campaign,
        user.uid,
        sessions,
        { title, at: new Date(when), durationMin: Number(duration) },
        editing?.id,
      );
      toast.success(editing ? 'Session modifiée.' : 'Session planifiée.');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? 'Modifier la session' : 'Planifier une session'}
      description="Les membres indiquent leur disponibilité et reçoivent un rappel."
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Titre (optionnel)">
          {(id) => (
            <Input
              id={id}
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Session 4 — Le phare noyé"
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Début">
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
          <Field label="Durée prévue">
            {(id) => (
              <Select id={id} value={duration} onChange={(e) => setDuration(e.target.value)}>
                {[60, 120, 180, 240, 300, 360].map((m) => (
                  <option key={m} value={m}>
                    {m / 60} h
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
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

function SummaryEditor({
  cid,
  session,
  onDone,
}: {
  cid: string;
  session: WithId<GameSession>;
  onDone: () => void;
}) {
  const [value, setValue] = useState(session.summary);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label="Résumé de la session"
        value={value}
        rows={10}
        maxLength={20000}
        onChange={(e) => setValue(e.target.value)}
        className="font-mono text-[13px]"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Annuler
        </Button>
        <Button
          variant="primary"
          size="sm"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await updateSummary(cid, session.id, value);
              toast.success('Chronique enregistrée.');
              onDone();
            } catch (e) {
              toast.error(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

function durationOf(s: GameSession): string | null {
  const a = s.startedAt?.toMillis();
  const b = s.endedAt?.toMillis();
  if (!a || !b || b <= a) return null;
  const min = Math.round((b - a) / 60000);
  if (min < 1) return null;
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`;
}

export function Chronicles() {
  const { campaign, members, isGM } = useCampaignContext();
  const user = useCurrentUser();
  const { data, loading } = useSessions(campaign.id);
  const [planning, setPlanning] = useState<WithId<GameSession> | 'new' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WithId<GameSession> | null>(null);
  if (loading && !data) return <FullPageSpinner />;
  const sessions = data ?? [];
  const now = Date.now();
  const upcoming = sessions.filter((s) => s.status === 'planned');
  const past = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (b.endedAt?.toMillis() ?? 0) - (a.endedAt?.toMillis() ?? 0));
  const act = (p: Promise<unknown>, ok: string) =>
    p.then(() => toast.success(ok)).catch((e) => toast.error(errorMessage(e)));

  return (
    <>
      <PageHeader
        eyebrow="Calendrier & récits"
        title="Chroniques"
        actions={
          isGM && (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setPlanning('new')}>
              Planifier une session
            </Button>
          )
        }
      />

      <section aria-labelledby="upcoming" className="mb-10">
        <h2 id="upcoming" className="mb-4 text-2xl text-vellum-50">
          À venir
        </h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-vellum-400">
            {isGM
              ? 'Aucune session planifiée. Fixe la prochaine date pour lancer les rappels.'
              : 'Pas encore de date fixée par le MJ.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {upcoming.map((s) => {
              const at = atOf(s);
              return (
                <li key={s.id} className="panel flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="label-mono text-wax-400">{at ? relativeTo(at, now) : 'Date à fixer'}</p>
                      <h3 className="font-display text-xl text-vellum-50 first-letter:uppercase">
                        {at ? formatLongDate(at) : 'Session'}
                      </h3>
                      {s.title && <p className="text-vellum-200">{s.title}</p>}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<CalendarPlus className="h-3.5 w-3.5" />}
                        onClick={() => downloadIcs(campaign, s)}
                      >
                        Ajouter à l’agenda
                      </Button>
                      {isGM && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => setPlanning(s)}
                          >
                            Modifier
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<CalendarX className="h-3.5 w-3.5" />}
                            onClick={() => act(cancelSession(campaign, sessions, s.id), 'Session annulée.')}
                          >
                            Annuler la session
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  <AvailabilityPicker cid={campaign.id} session={s} uid={user.uid} />
                  <div>
                    <p className="label-mono mb-1.5">Disponibilités</p>
                    <AvailabilityList session={s} members={members} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="past">
        <h2 id="past" className="mb-4 text-2xl text-vellum-50">
          Sessions jouées
        </h2>
        {past.length === 0 ? (
          <EmptyState
            icon={<ScrollText />}
            title="La chronique est vierge"
            description="À la fin de chaque partie, le MJ consigne ici le résumé et l’expérience gagnée."
          />
        ) : (
          <ol className="flex flex-col gap-6">
            {past.map((s, i) => {
              const when = s.startedAt?.toMillis() ?? atOf(s);
              const dur = durationOf(s);
              return (
                <li key={s.id} className="panel panel-ornate flex flex-col gap-4 p-6 [--cut:18px]">
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="label-mono">
                        Session {String(past.length - i).padStart(2, '0')}
                        {when && ` · ${new Date(when).toLocaleDateString('fr-FR', { dateStyle: 'long' })}`}
                        {dur && ` · ${dur}`}
                      </p>
                      <h3 className="font-display text-2xl text-vellum-50">
                        {s.title || 'Session sans titre'}
                      </h3>
                    </div>
                    {isGM && editing !== s.id && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => setEditing(s.id)}
                        >
                          Modifier le résumé
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          aria-label={`Supprimer la chronique ${s.title || 'sans titre'}`}
                          onClick={() => setRemoving(s)}
                        />
                      </div>
                    )}
                  </header>
                  {editing === s.id ? (
                    <SummaryEditor cid={campaign.id} session={s} onDone={() => setEditing(null)} />
                  ) : s.summary ? (
                    <div className="max-w-3xl">
                      <RichText source={s.summary} />
                    </div>
                  ) : (
                    <p className="text-sm text-vellum-400 italic">Pas de résumé.</p>
                  )}
                  {s.xp.length > 0 && (
                    <div>
                      <p className="label-mono mb-1.5">Expérience</p>
                      <ul className="flex flex-wrap gap-2">
                        {s.xp.map((x) => (
                          <li
                            key={x.actorId}
                            className="border border-ochre-400/40 px-2 py-0.5 text-sm text-vellum-100"
                          >
                            {x.name} <span className="font-mono text-ochre-400">+{x.amount} XP</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {planning && (
        <PlanDialog
          open
          onOpenChange={(o) => !o && setPlanning(null)}
          sessions={sessions}
          editing={planning === 'new' ? null : planning}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Supprimer cette chronique ?"
        description="Le résumé et la trace de l’XP seront perdus (l’XP déjà reportée sur les fiches reste)."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          if (removing) await act(deleteSession(campaign, sessions, removing.id), 'Chronique supprimée.');
        }}
      />
    </>
  );
}
