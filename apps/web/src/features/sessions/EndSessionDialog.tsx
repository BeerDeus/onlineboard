import type { RuleSystem } from '@onlineboard/engine';
import {
  type Actor,
  type Campaign,
  type GameSession,
  type Member,
  type WithId,
  XP_FIELD_ID,
  type XpAward,
} from '@onlineboard/shared';
import { RefreshCw, Square } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Textarea } from '@/ui/Field';
import { draftFromChat, findNext, finishSession } from './api';

/**
 * Fin de partie : chronique (brouillon tiré du chat), XP par personnage joueur,
 * report sur le champ « xp » des fiches si le système en a un.
 */
export function EndSessionDialog({
  open,
  onOpenChange,
  campaign,
  members,
  sessions,
  actors,
  system,
  uid,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  campaign: WithId<Campaign>;
  members: WithId<Member>[];
  sessions: WithId<GameSession>[];
  actors: WithId<Actor>[];
  system: RuleSystem | null;
  uid: string;
}) {
  const pcs = useMemo(() => actors.filter((a) => a.kind === 'pc'), [actors]);
  const next = findNext(sessions);
  const hasXpField = !!system?.fields.some((f) => f.id === XP_FIELD_ID && f.type === 'number');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [xp, setXp] = useState<Record<string, string>>({});
  const [all, setAll] = useState('');
  const [applyXp, setApplyXp] = useState(true);
  const [drafting, setDrafting] = useState(false);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);

  async function draft() {
    setDrafting(true);
    try {
      setSummary(await draftFromChat(campaign, members));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDrafting(false);
    }
  }

  // Ouverture : titre de la session prévue, brouillon tiré du chat
  // biome-ignore lint/correctness/useExhaustiveDependencies: initialisation a l'ouverture
  useEffect(() => {
    if (!open) return;
    const t = next?.title || campaign.session.title || '';
    setTitle(t);
    setXp({});
    setAll('');
    draft();
  }, [open]);

  async function finish(withChronicle: boolean) {
    setBusy(withChronicle ? 'save' : 'skip');
    try {
      const awards: XpAward[] = pcs
        .map((a) => ({ actorId: a.id, name: a.name, amount: Math.round(Number(xp[a.id] || 0)) }))
        .filter((x) => Number.isFinite(x.amount) && x.amount !== 0);
      await finishSession(
        campaign,
        uid,
        sessions,
        withChronicle
          ? {
              title,
              summary,
              xp: awards,
              applyXp: hasXpField && applyXp,
              currentXp: Object.fromEntries(pcs.map((a) => [a.id, a.data?.[XP_FIELD_ID]])),
            }
          : null,
      );
      toast.success(withChronicle ? 'Session terminée, chronique enregistrée.' : 'Session terminée.');
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    finish(true);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Terminer la session"
      description="Les joueurs retournent en salle d’attente. La chronique rejoint la page Chroniques."
      size="lg"
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Titre de la session">
          {(id) => <Input id={id} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <div className="flex flex-col gap-2">
          <div className="flex items-end justify-between gap-2">
            <label htmlFor="session-summary" className="label-mono">
              Résumé
            </label>
            <Button
              size="sm"
              variant="ghost"
              loading={drafting}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => draft()}
            >
              Brouillon depuis le chat
            </Button>
          </div>
          <Textarea
            id="session-summary"
            value={summary}
            maxLength={20000}
            rows={9}
            onChange={(e) => setSummary(e.target.value)}
            className="font-mono text-[13px]"
          />
        </div>

        {pcs.length > 0 && (
          <fieldset className="flex flex-col gap-3 border border-night-700 p-4">
            <legend className="label-mono px-1">Expérience</legend>
            <div className="flex items-end gap-2">
              <Field label="Même XP pour tous" className="flex-1">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    value={all}
                    onChange={(e) => setAll(e.target.value)}
                  />
                )}
              </Field>
              <Button
                onClick={() => setXp(Object.fromEntries(pcs.map((a) => [a.id, all])))}
                disabled={!all.trim()}
              >
                Répartir
              </Button>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {pcs.map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <label htmlFor={`xp-${a.id}`} className="min-w-0 flex-1 truncate text-sm text-vellum-100">
                    {a.name}
                    {hasXpField && (
                      <span className="ml-1.5 font-mono text-[11px] text-vellum-400">
                        ({Number(a.data?.[XP_FIELD_ID] ?? 0)} XP)
                      </span>
                    )}
                  </label>
                  <div className="w-24 shrink-0">
                    <Input
                      id={`xp-${a.id}`}
                      type="number"
                      inputMode="numeric"
                      className="text-right"
                      aria-label={`XP de ${a.name}`}
                      value={xp[a.id] ?? ''}
                      onChange={(e) => setXp((x) => ({ ...x, [a.id]: e.target.value }))}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {hasXpField ? (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200">
                <input
                  type="checkbox"
                  className="accent-wax-500"
                  checked={applyXp}
                  onChange={(e) => setApplyXp(e.target.checked)}
                />
                Ajouter l’XP au champ « xp » des fiches
              </label>
            ) : (
              <p className="text-xs leading-relaxed text-vellum-400">
                L’XP est notée dans la chronique. Pour la reporter sur les fiches, ajoute aux règles un champ
                Nombre de référence « xp ».
              </p>
            )}
          </fieldset>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" loading={busy === 'skip'} disabled={!!busy} onClick={() => finish(false)}>
            Terminer sans chronique
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={busy === 'save'}
            disabled={!!busy}
            icon={<Square className="h-4 w-4" />}
          >
            Enregistrer et terminer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
