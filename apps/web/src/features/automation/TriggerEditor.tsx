import {
  TOKEN_CONDITIONS,
  TRIGGER_ACTION_LABELS,
  TRIGGER_ACTIONS,
  TRIGGER_EVENT_LABELS,
  TRIGGER_EVENTS,
  TRIGGER_WHO,
  TRIGGER_WHO_LABELS,
  type TriggerAction,
  type TriggerActionType,
  type TriggerDoc,
  type WithId,
} from '@onlineboard/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Input, Select, Textarea } from '@/ui/Field';
import { createTrigger, saveTrigger, type TriggerDraft } from './api';
import { doorLabel, useAutomationRefs, useSceneRegions, useSceneWalls } from './hooks';

export const EMPTY_TRIGGER: TriggerDraft = {
  name: '',
  enabled: true,
  event: { type: 'enter', regionId: null, sceneId: null, wallId: null },
  condition: { who: 'any', name: '', once: false, chance: 100 },
  actions: [],
};

export function defaultAction(type: TriggerActionType): TriggerAction {
  switch (type) {
    case 'chat':
      return { type, text: '', secret: false };
    case 'roll':
      return { type, formula: '1d20', label: '', secret: false };
    case 'damage':
      return { type, formula: '1d6', label: 'Piège' };
    case 'condition':
      return { type, condition: TOKEN_CONDITIONS[0] ?? 'à terre', add: true };
    case 'journal':
      return { type, journalId: '' };
    case 'sound':
      return { type, name: '', url: '', volume: 1 };
    case 'playlist':
      return { type, playlistId: '', stop: false };
    case 'door':
      return { type, sceneId: '', wallId: '', state: 'open' };
    case 'teleport':
      return { type, regionId: '' };
    case 'scene':
      return { type, sceneId: '' };
    case 'table':
      return { type, tableName: '', secret: false };
    case 'script':
      return { type, scriptId: '' };
  }
}

/** Ce qui manque pour qu'une action fonctionne (null = complete). */
function actionIssue(a: TriggerAction): string | null {
  switch (a.type) {
    case 'chat':
      return a.text.trim() ? null : 'message vide';
    case 'roll':
    case 'damage':
      return a.formula.trim() ? null : 'formule vide';
    case 'journal':
      return a.journalId ? null : 'page à choisir';
    case 'sound':
      return a.url ? null : 'son à choisir';
    case 'playlist':
      return a.playlistId ? null : 'playlist à choisir';
    case 'door':
      return a.wallId ? null : 'porte à choisir';
    case 'teleport':
      return a.regionId ? null : 'destination à choisir';
    case 'scene':
      return a.sceneId ? null : 'scène à choisir';
    case 'table':
      return a.tableName ? null : 'table à choisir';
    case 'script':
      return a.scriptId ? null : 'script à choisir';
    default:
      return null;
  }
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="label-mono text-[10px]">{label}</span>
      {children}
    </div>
  );
}

/**
 * Formulaire « Quand [evenement] si [condition] alors [actions] ».
 * `trigger` absent : creation (avec `initial`).
 */
export function TriggerEditor({
  cid,
  uid,
  open,
  onOpenChange,
  trigger,
  initial,
  onSaved,
}: {
  cid: string;
  uid: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  trigger?: WithId<TriggerDoc> | null;
  initial?: Partial<TriggerDraft>;
  onSaved?: (id: string) => void;
}) {
  const refs = useAutomationRefs(cid, uid);
  const [d, setD] = useState<TriggerDraft>(EMPTY_TRIGGER);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setD(
      trigger
        ? {
            name: trigger.name,
            enabled: trigger.enabled,
            event: trigger.event,
            condition: trigger.condition,
            actions: trigger.actions,
          }
        : {
            ...EMPTY_TRIGGER,
            ...initial,
            event: { ...EMPTY_TRIGGER.event, ...initial?.event },
            condition: { ...EMPTY_TRIGGER.condition, ...initial?.condition },
          },
    );
  }, [open, trigger, initial]);

  const ev = d.event;
  const needsScene = ev.type === 'enter' || ev.type === 'leave' || ev.type === 'door-open';
  const evScene = ev.sceneId ?? refs.scenes[0]?.id ?? null;
  const regions = useSceneRegions(cid, needsScene ? evScene : null);
  const walls = useSceneWalls(cid, ev.type === 'door-open' ? evScene : null);
  const grid = refs.scenes.find((s) => s.id === evScene)?.grid.size ?? 70;
  const doors = walls.filter((w) => w.kind === 'door' || w.kind === 'secret');
  const tokenEvent =
    ev.type === 'enter' ||
    ev.type === 'leave' ||
    ev.type === 'bar-zero' ||
    ev.type === 'turn-start' ||
    ev.type === 'crit';

  const setEv = (patch: Partial<TriggerDraft['event']>) =>
    setD((x) => ({ ...x, event: { ...x.event, ...patch } }));
  const setCond = (patch: Partial<TriggerDraft['condition']>) =>
    setD((x) => ({ ...x, condition: { ...x.condition, ...patch } }));
  const setAction = (i: number, a: TriggerAction) =>
    setD((x) => ({ ...x, actions: x.actions.map((y, j) => (j === i ? a : y)) }));
  const move = (i: number, by: number) =>
    setD((x) => {
      const list = [...x.actions];
      const [a] = list.splice(i, 1);
      if (a) list.splice(Math.max(0, Math.min(list.length, i + by)), 0, a);
      return { ...x, actions: list };
    });

  const problems = [
    !d.name.trim() && 'nom',
    needsScene && ev.type !== 'door-open' && !ev.regionId && 'région',
    d.actions.length === 0 && 'au moins une action',
    ...d.actions.map((a, i) => {
      const p = actionIssue(a);
      return p && `action ${i + 1} : ${p}`;
    }),
  ].filter(Boolean) as string[];

  const save = async () => {
    setBusy(true);
    try {
      const draft: TriggerDraft = {
        ...d,
        event: { ...ev, sceneId: needsScene ? evScene : null, regionId: needsScene ? ev.regionId : null },
      };
      let id = trigger?.id;
      if (id) await saveTrigger(cid, id, draft);
      else id = await createTrigger(cid, draft);
      toast.success(trigger ? 'Déclencheur enregistré.' : 'Déclencheur créé.');
      onSaved?.(id);
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={trigger ? `Déclencheur « ${trigger.name} »` : 'Nouveau déclencheur'}
      description="Quand… si… alors… — exécuté par ton navigateur pendant la partie."
      footer={
        <>
          {problems.length > 0 && (
            <p className="mr-auto self-center text-xs text-vellum-400">À compléter : {problems.join(', ')}</p>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button variant="primary" disabled={busy || problems.length > 0} onClick={save}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Row label="Nom">
          <Input
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
            placeholder="Dalle piégée du couloir"
            aria-label="Nom du déclencheur"
            maxLength={80}
          />
        </Row>

        <fieldset className="flex flex-col gap-3 border-l-2 border-wax-500 pl-4">
          <legend className="mb-2 font-display text-lg text-vellum-50">Quand</legend>
          <Select
            value={ev.type}
            onChange={(e) => setEv({ type: e.target.value as TriggerDraft['event']['type'] })}
            aria-label="Événement"
          >
            {TRIGGER_EVENTS.map((t) => (
              <option key={t} value={t}>
                {TRIGGER_EVENT_LABELS[t]}
              </option>
            ))}
          </Select>
          {needsScene && (
            <div className="grid grid-cols-2 gap-3">
              <Row label="Scène">
                <Select
                  value={evScene ?? ''}
                  onChange={(e) => setEv({ sceneId: e.target.value || null, regionId: null, wallId: null })}
                  aria-label="Scène de l’événement"
                >
                  {refs.scenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Row>
              {ev.type === 'door-open' ? (
                <Row label="Porte">
                  <Select
                    value={ev.wallId ?? ''}
                    onChange={(e) => setEv({ wallId: e.target.value || null })}
                    aria-label="Porte surveillée"
                  >
                    <option value="">N’importe quelle porte</option>
                    {doors.map((w, i) => (
                      <option key={w.id} value={w.id}>
                        {doorLabel(w, grid, i)}
                      </option>
                    ))}
                  </Select>
                </Row>
              ) : (
                <Row label="Région">
                  <Select
                    value={ev.regionId ?? ''}
                    onChange={(e) => setEv({ regionId: e.target.value || null })}
                    aria-label="Région"
                  >
                    <option value="">— choisir —</option>
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                </Row>
              )}
            </div>
          )}
          {needsScene && ev.type !== 'door-open' && regions.length === 0 && (
            <p className="text-xs text-vellum-400">
              Aucune région sur cette scène : trace-en une à la table avec l’outil « Régions & pièges » (R).
            </p>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3 border-l-2 border-ochre-400 pl-4">
          <legend className="mb-2 font-display text-lg text-vellum-50">Si</legend>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Qui">
              <Select
                value={d.condition.who}
                disabled={!tokenEvent}
                onChange={(e) => setCond({ who: e.target.value as TriggerDraft['condition']['who'] })}
                aria-label="Qui déclenche"
              >
                {TRIGGER_WHO.map((w) => (
                  <option key={w} value={w}>
                    {TRIGGER_WHO_LABELS[w]}
                  </option>
                ))}
              </Select>
            </Row>
            {d.condition.who === 'named' && tokenEvent ? (
              <Row label="Nom contient">
                <Input
                  value={d.condition.name}
                  onChange={(e) => setCond({ name: e.target.value })}
                  aria-label="Nom du jeton"
                  placeholder="Ayla"
                />
              </Row>
            ) : (
              <Row label="Chance (%)">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={d.condition.chance}
                  onChange={(e) => setCond({ chance: Number(e.target.value) || 0 })}
                  aria-label="Chance en pourcentage"
                />
              </Row>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-vellum-200">
            <input
              type="checkbox"
              checked={d.condition.once}
              onChange={(e) => setCond({ once: e.target.checked })}
              className="accent-wax-500"
            />
            Une seule fois (se désactive ensuite)
          </label>
        </fieldset>

        <fieldset className="flex flex-col gap-3 border-l-2 border-verdigris-400 pl-4">
          <legend className="mb-2 font-display text-lg text-vellum-50">Alors</legend>
          {d.actions.length === 0 && (
            <p className="text-xs text-vellum-400">
              Ajoute une ou plusieurs actions, exécutées dans l’ordre.
            </p>
          )}
          <ol className="flex flex-col gap-2">
            {d.actions.map((a, i) => (
              <li
                key={i}
                className="cut-sm flex flex-col gap-2 bg-night-800/70 p-3"
                aria-label={`Action ${i + 1}`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-wax-400">{String(i + 1).padStart(2, '0')}</span>
                  <span className="flex-1 text-sm text-vellum-100">{TRIGGER_ACTION_LABELS[a.type]}</span>
                  <button
                    type="button"
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    aria-label="Monter"
                    className="p-1 text-vellum-400 hover:text-vellum-50 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    disabled={i === d.actions.length - 1}
                    aria-label="Descendre"
                    className="p-1 text-vellum-400 hover:text-vellum-50 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setD((x) => ({ ...x, actions: x.actions.filter((_, j) => j !== i) }))}
                    aria-label={`Supprimer l’action ${i + 1}`}
                    className="p-1 text-vellum-400 hover:text-crimson-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ActionFields cid={cid} a={a} set={(x) => setAction(i, x)} refs={refs} />
              </li>
            ))}
          </ol>
          {d.actions.length < 12 && (
            <div className="flex items-center gap-2">
              <Select
                value=""
                onChange={(e) => {
                  const t = e.target.value as TriggerActionType;
                  if (t) setD((x) => ({ ...x, actions: [...x.actions, defaultAction(t)] }));
                }}
                aria-label="Ajouter une action"
                className="flex-1"
              >
                <option value="">+ Ajouter une action…</option>
                {TRIGGER_ACTIONS.map((t) => (
                  <option key={t} value={t}>
                    {TRIGGER_ACTION_LABELS[t]}
                  </option>
                ))}
              </Select>
              <Plus className="h-4 w-4 text-vellum-400" />
            </div>
          )}
          <p className="text-[11px] text-vellum-400">
            Dans les textes : <code className="font-mono">{'{jeton}'}</code>,{' '}
            <code className="font-mono">{'{region}'}</code>, <code className="font-mono">{'{round}'}</code>.
          </p>
        </fieldset>
      </div>
    </Dialog>
  );
}

function ActionFields({
  cid,
  a,
  set,
  refs,
}: {
  cid: string;
  a: TriggerAction;
  set: (a: TriggerAction) => void;
  refs: ReturnType<typeof useAutomationRefs>;
}) {
  const [picking, setPicking] = useState(false);
  const sceneFor = a.type === 'door' ? a.sceneId || refs.scenes[0]?.id || null : null;
  const walls = useSceneWalls(cid, a.type === 'door' ? sceneFor : null);
  const secret = (checked: boolean, on: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-xs text-vellum-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => on(e.target.checked)}
        className="accent-wax-500"
      />
      Visible du MJ seulement
    </label>
  );
  switch (a.type) {
    case 'chat':
      return (
        <>
          <Textarea
            rows={2}
            value={a.text}
            onChange={(e) => set({ ...a, text: e.target.value })}
            placeholder="Un déclic sourd résonne sous les pieds de {jeton}…"
            aria-label="Texte du message"
          />
          {secret(a.secret, (v) => set({ ...a, secret: v }))}
        </>
      );
    case 'roll':
      return (
        <>
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <Input
              value={a.formula}
              onChange={(e) => set({ ...a, formula: e.target.value })}
              aria-label="Formule"
              placeholder="1d20+5"
            />
            <Input
              value={a.label}
              onChange={(e) => set({ ...a, label: e.target.value })}
              aria-label="Libellé du jet"
              placeholder="Perception passive"
            />
          </div>
          {secret(a.secret, (v) => set({ ...a, secret: v }))}
        </>
      );
    case 'damage':
      return (
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <Input
            value={a.formula}
            onChange={(e) => set({ ...a, formula: e.target.value })}
            aria-label="Formule de dégâts"
            placeholder="2d6"
          />
          <Input
            value={a.label}
            onChange={(e) => set({ ...a, label: e.target.value })}
            aria-label="Libellé des dégâts"
            placeholder="Fléchettes empoisonnées"
          />
        </div>
      );
    case 'condition':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={a.add ? 'add' : 'remove'}
            onChange={(e) => set({ ...a, add: e.target.value === 'add' })}
            aria-label="Ajouter ou retirer"
          >
            <option value="add">Ajouter l’état</option>
            <option value="remove">Retirer l’état</option>
          </Select>
          <Select
            value={a.condition}
            onChange={(e) => set({ ...a, condition: e.target.value })}
            aria-label="État"
          >
            {TOKEN_CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
      );
    case 'journal':
      return (
        <Select
          value={a.journalId}
          onChange={(e) => set({ ...a, journalId: e.target.value })}
          aria-label="Page du journal"
        >
          <option value="">— choisir une page —</option>
          {refs.journal
            .filter((j) => j.kind !== 'note')
            .map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
        </Select>
      );
    case 'sound':
      return (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
            {a.url ? 'Changer' : 'Choisir un son'}
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm text-vellum-200">{a.name || 'Aucun son'}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={a.volume}
            onChange={(e) => set({ ...a, volume: Number(e.target.value) })}
            aria-label="Volume du son"
            className="w-24 accent-wax-500"
          />
          <AssetPickerDialog
            cid={cid}
            open={picking}
            onOpenChange={setPicking}
            kinds={['audio']}
            title="Son du déclencheur"
            onPick={(asset) => set({ ...a, url: asset.url, name: asset.name.replace(/\.[a-z0-9]+$/i, '') })}
          />
        </div>
      );
    case 'playlist':
      return (
        <div className="grid grid-cols-[2fr_1fr] gap-2">
          <Select
            value={a.playlistId}
            onChange={(e) => set({ ...a, playlistId: e.target.value })}
            aria-label="Playlist"
          >
            <option value="">— choisir une playlist —</option>
            {refs.playlists
              .filter((p) => p.mode !== 'sfx')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
          <Select
            value={a.stop ? 'stop' : 'play'}
            onChange={(e) => set({ ...a, stop: e.target.value === 'stop' })}
            aria-label="Lancer ou arrêter"
          >
            <option value="play">Lancer</option>
            <option value="stop">Arrêter</option>
          </Select>
        </div>
      );
    case 'door': {
      const grid = refs.scenes.find((s) => s.id === sceneFor)?.grid.size ?? 70;
      const doors = walls.filter((w) => w.kind === 'door' || w.kind === 'secret');
      return (
        <div className="grid grid-cols-3 gap-2">
          <Select
            value={sceneFor ?? ''}
            onChange={(e) => set({ ...a, sceneId: e.target.value, wallId: '' })}
            aria-label="Scène de la porte"
          >
            {refs.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select
            value={a.wallId}
            onChange={(e) => set({ ...a, sceneId: sceneFor ?? '', wallId: e.target.value })}
            aria-label="Porte"
          >
            <option value="">— porte —</option>
            {doors.map((w, i) => (
              <option key={w.id} value={w.id}>
                {doorLabel(w, grid, i)}
              </option>
            ))}
          </Select>
          <Select
            value={a.state}
            onChange={(e) => set({ ...a, state: e.target.value as typeof a.state })}
            aria-label="Effet sur la porte"
          >
            <option value="open">Ouvrir</option>
            <option value="close">Fermer</option>
            <option value="lock">Verrouiller</option>
            <option value="unlock">Déverrouiller</option>
          </Select>
        </div>
      );
    }
    case 'teleport':
      return <TeleportField cid={cid} a={a} set={set} refs={refs} />;
    case 'scene':
      return (
        <Select
          value={a.sceneId}
          onChange={(e) => set({ ...a, sceneId: e.target.value })}
          aria-label="Scène à montrer"
        >
          <option value="">— choisir une scène —</option>
          {refs.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      );
    case 'table':
      return (
        <>
          <Select
            value={a.tableName}
            onChange={(e) => set({ ...a, tableName: e.target.value })}
            aria-label="Table aléatoire"
          >
            <option value="">— choisir une table —</option>
            {refs.tables.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </Select>
          {secret(a.secret, (v) => set({ ...a, secret: v }))}
        </>
      );
    case 'script':
      return (
        <Select
          value={a.scriptId}
          onChange={(e) => set({ ...a, scriptId: e.target.value })}
          aria-label="Script"
        >
          <option value="">— choisir un script —</option>
          {refs.scripts.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      );
  }
}

/** Destination : une region d'une scene (le jeton y est deplace, sur la meme scene). */
function TeleportField({
  cid,
  a,
  set,
  refs,
}: {
  cid: string;
  a: Extract<TriggerAction, { type: 'teleport' }>;
  set: (a: TriggerAction) => void;
  refs: ReturnType<typeof useAutomationRefs>;
}) {
  const [sid, setSid] = useState<string | null>(refs.scenes[0]?.id ?? null);
  const regions = useSceneRegions(cid, sid);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Select
        value={sid ?? ''}
        onChange={(e) => setSid(e.target.value || null)}
        aria-label="Scène de la destination"
      >
        {refs.scenes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Select
        value={a.regionId}
        onChange={(e) => set({ ...a, regionId: e.target.value })}
        aria-label="Région de destination"
      >
        <option value="">— centre de la région —</option>
        {regions.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
