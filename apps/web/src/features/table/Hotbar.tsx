import { computeSheet } from '@onlineboard/engine';
import { MACRO_LIMITS, type Macro, type WithId } from '@onlineboard/shared';
import { ListPlus, Pencil, Plus, Trash2, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { deleteMacro, saveMacro, setMacroSlot } from '@/features/tools/api';
import { CommandError, runCommand } from '@/features/tools/commands';
import { useCommandContext, useMacros } from '@/features/tools/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { CHAT_HELP } from './chatCommands';
import { useTable } from './TableContext';

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const keyOf = (slot: number) => String(slot);

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/** Barre rapide : 10 emplacements (touches 1 a 0) pour les macros personnelles. */
export function Hotbar() {
  const { cid, uid, myName, myColor, actors, system } = useTable();
  const macros = useMacros(cid, uid).data ?? [];
  const base = useCommandContext({ uid, name: myName, color: myColor });
  // Les jets des macros utilisent la fiche du premier PJ du joueur (@for.mod…)
  const mine = actors.find((a) => a.kind === 'pc' && a.ownerIds.includes(uid));
  const rollContext = useMemo(
    () =>
      mine && system
        ? (computeSheet(system, mine.data as never).context as Record<string, unknown>)
        : undefined,
    [mine, system],
  );
  const ctx = useMemo(() => ({ ...base, rollContext }), [base, rollContext]);
  const [editing, setEditing] = useState<{ macro: WithId<Macro> | null; slot: number | null } | null>(null);
  const [manage, setManage] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const bySlot = new Map(macros.filter((m) => m.slot !== null).map((m) => [m.slot!, m]));

  const run = async (m: WithId<Macro>) => {
    setFlash(m.slot);
    setTimeout(() => setFlash(null), 250);
    try {
      await runCommand(m.command, ctx);
    } catch (e) {
      toast.error(e instanceof CommandError ? `${m.name} : ${e.message}` : errorMessage(e));
    }
  };

  // Raccourcis clavier 1..0
  const runRef = useRef(run);
  runRef.current = run;
  const slotsRef = useRef(bySlot);
  slotsRef.current = bySlot;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[role=dialog]'))
        return;
      if (!/^[0-9]$/.test(e.key)) return;
      const m = slotsRef.current.get(Number(e.key));
      if (m) {
        e.preventDefault();
        void runRef.current(m);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div
        className="pointer-events-auto absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 items-stretch gap-px bg-night-700/80 p-px shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur sm:flex"
        role="toolbar"
        aria-label="Barre rapide"
      >
        {SLOTS.map((slot) => {
          const m = bySlot.get(slot);
          return (
            <div key={slot} className="group relative">
              <button
                type="button"
                onClick={() => (m ? run(m) : setEditing({ macro: null, slot }))}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setEditing({ macro: m ?? null, slot });
                }}
                title={m ? `${m.name} — ${m.command}\nClic droit : modifier` : 'Nouvelle macro'}
                aria-label={m ? `Macro ${m.name}` : `Emplacement ${keyOf(slot)} vide`}
                className={cn(
                  'relative flex h-12 w-[4.4rem] flex-col items-center justify-center bg-night-900/95 px-1 transition-colors',
                  m ? 'text-vellum-100 hover:bg-night-800' : 'text-night-500 hover:text-vellum-400',
                  flash === slot && 'bg-wax-500/40',
                )}
              >
                <span className="absolute top-0.5 left-1 font-mono text-[9px] text-vellum-400">
                  {keyOf(slot)}
                </span>
                {m ? (
                  <span className="line-clamp-2 text-center text-[11px] leading-tight">{m.name}</span>
                ) : (
                  <Plus className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100" />
                )}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => setManage(true)}
          className="flex w-9 items-center justify-center bg-night-900/95 text-vellum-400 hover:text-wax-300"
          aria-label="Gérer les macros"
          title="Gérer les macros"
        >
          <ListPlus className="h-4 w-4" />
        </button>
      </div>

      <MacroDialog
        open={!!editing}
        macro={editing?.macro ?? null}
        slot={editing?.slot ?? null}
        all={macros}
        onClose={() => setEditing(null)}
      />
      <Dialog
        open={manage}
        onOpenChange={setManage}
        title="Mes macros"
        description="Clic sur un emplacement vide de la barre pour en créer une. Touches 1 à 0 pour les lancer."
      >
        <ul className="flex flex-col">
          {macros.map((m) => (
            <li key={m.id} className="flex items-center gap-2 border-t border-night-800 py-2">
              <Zap className="h-3.5 w-3.5 shrink-0 text-wax-400" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-vellum-100">{m.name}</span>
                <span className="block truncate font-mono text-[10px] text-vellum-400">{m.command}</span>
              </span>
              <Select
                value={m.slot === null ? '' : String(m.slot)}
                onChange={(e) =>
                  setMacroSlot(
                    cid,
                    m.id,
                    e.target.value === '' ? null : Number(e.target.value),
                    macros,
                  ).catch((err) => toast.error(errorMessage(err)))
                }
                className="h-8 w-24 text-xs"
                aria-label={`Emplacement de ${m.name}`}
              >
                <option value="">—</option>
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    Touche {keyOf(s)}
                  </option>
                ))}
              </Select>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Modifier ${m.name}`}
                onClick={() => setEditing({ macro: m, slot: m.slot })}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
          {macros.length === 0 && <p className="text-sm text-vellum-400">Aucune macro pour l’instant.</p>}
        </ul>
        <Button
          className="mt-4"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => setEditing({ macro: null, slot: null })}
        >
          Nouvelle macro
        </Button>
      </Dialog>
    </>
  );
}

function MacroDialog({
  open,
  macro,
  slot,
  all,
  onClose,
}: {
  open: boolean;
  macro: WithId<Macro> | null;
  slot: number | null;
  all: WithId<Macro>[];
  onClose: () => void;
}) {
  const { cid, uid } = useTable();
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [s, setS] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(macro?.name ?? '');
    setCommand(macro?.command ?? '');
    setS(macro ? macro.slot : slot);
  }, [open, macro, slot]);

  const save = async () => {
    setBusy(true);
    try {
      await saveMacro(cid, uid, macro?.id ?? null, { name, command, slot: s }, all);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={macro ? `Macro « ${macro.name} »` : 'Nouvelle macro'}
      description="Une commande par ligne : elles s’enchaînent. Les jets utilisent la fiche de ton personnage (@for.mod…)."
      footer={
        <>
          {macro && (
            <Button
              variant="danger"
              className="mr-auto"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => deleteMacro(cid, macro.id).then(onClose, (e) => toast.error(errorMessage(e)))}
            >
              Supprimer
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={busy} disabled={!name.trim() || !command.trim()} onClick={save}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Field label="Nom">
            {(id) => (
              <Input
                id={id}
                value={name}
                maxLength={MACRO_LIMITS.name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Attaque à l’épée"
              />
            )}
          </Field>
          <Field label="Touche">
            {(id) => (
              <Select
                id={id}
                value={s === null ? '' : String(s)}
                onChange={(e) => setS(e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">Aucune</option>
                {SLOTS.map((x) => (
                  <option key={x} value={x}>
                    {keyOf(x)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Commandes">
          {(id) => (
            <Textarea
              id={id}
              value={command}
              maxLength={MACRO_LIMITS.command}
              rows={4}
              className="font-mono text-xs"
              onChange={(e) => setCommand(e.target.value)}
              placeholder={'/r 1d20 + @for.mod # Attaque\n/r 1d8 + @for.mod # Dégâts'}
            />
          )}
        </Field>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
          {CHAT_HELP.filter(([c]) => c !== '/aide').map(([c, d]) => (
            <div key={c} className="contents">
              <dt className="font-mono text-wax-300">{c}</dt>
              <dd className="text-vellum-400">{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}
