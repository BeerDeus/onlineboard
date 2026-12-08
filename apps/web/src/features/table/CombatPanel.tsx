import {
  addCombatant,
  type Combatant,
  type CombatState,
  computeSheet,
  currentId,
  EMPTY_COMBAT,
  initiativeExpression,
  nextTurn,
  prevTurn,
  removeCombatant,
  startCombat,
  updateCombatant,
} from '@onlineboard/engine';
import { GM_ROLES, TOKEN_CONDITIONS } from '@onlineboard/shared';
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  Eye,
  EyeOff,
  Flag,
  Plus,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { clearCombat, endOwnTurn, saveCombat, setOwnInitiative } from '@/features/combat/api';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Field';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/Menu';
import { type Audience, PUBLIC, sendRoll, sendSystem } from './api';
import { useTable } from './TableContext';

/** Tracker d'initiative : ordre, tours, rounds, effets a duree. */
export function CombatPanel() {
  const { members, me } = useCampaignContext();
  const { cid, uid, isGM, combat, tokens, actors, system, sceneId, selectedId, engine, myName, myColor } =
    useTable();
  const [manual, setManual] = useState('');
  const [effectFor, setEffectFor] = useState<string | null>(null);
  const author = { uid, name: myName, color: myColor };
  const gmIds = useMemo(() => members.filter((m) => GM_ROLES.includes(m.role)).map((m) => m.id), [members]);
  const tokenById = useMemo(() => new Map(tokens.map((t) => [t.id, t])), [tokens]);
  const actorById = useMemo(() => new Map(actors.map((a) => [a.id, a])), [actors]);
  const cur = currentId(combat);

  const nameOf = (c: Combatant) =>
    c.name ||
    (c.tokenId ? tokenById.get(c.tokenId)?.name : '') ||
    (c.actorId ? actorById.get(c.actorId)?.name : '') ||
    (isGM ? 'Combattant caché' : '???');
  const imageOf = (c: Combatant) =>
    c.imageUrl ??
    (c.tokenId ? tokenById.get(c.tokenId)?.imageUrl : null) ??
    (c.actorId ? actorById.get(c.actorId)?.portraitUrl : null) ??
    null;

  const save = (s: CombatState) => saveCombat(cid, s).catch((e) => toast.error(errorMessage(e)));
  const safe = (fn: () => CombatState) => {
    try {
      return save(fn());
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  // ---------- Ajouts ----------
  const fromToken = (tid: string): Combatant | null => {
    const t = tokenById.get(tid);
    if (!t) return null;
    const a = t.actorId ? actorById.get(t.actorId) : undefined;
    return {
      name: t.name || a?.name || 'Jeton',
      tokenId: t.id,
      actorId: t.actorId ?? null,
      imageUrl: t.imageUrl,
      initiative: null,
      hidden: t.hidden,
      ownerIds: a?.ownerIds ?? t.ownerIds,
      effects: [],
      defeated: false,
    };
  };
  const inCombat = (tid: string) => Object.values(combat.combatants).some((c) => c.tokenId === tid);
  const addTokens = (ids: string[]) =>
    safe(() => {
      let s: CombatState = { ...combat, sceneId: combat.sceneId ?? sceneId };
      for (const id of ids) {
        if (inCombat(id)) continue;
        const c = fromToken(id);
        if (c) s = addCombatant(s, nanoid(10), c);
      }
      return s;
    });

  // ---------- Initiative ----------
  const rollFor = async (c: Combatant): Promise<number> => {
    const a = c.actorId ? actorById.get(c.actorId) : undefined;
    const context = a && system ? computeSheet(system, a.data as never).context : undefined;
    const secret = c.hidden || a?.kind !== 'pc';
    const audience: Audience = secret && isGM ? { visibleTo: gmIds, whisperNames: ['MJ'] } : PUBLIC;
    const label = `Initiative — ${nameOf(c)}`;
    try {
      return (await sendRoll(cid, author, initiativeExpression(system), label, audience, context)).total;
    } catch {
      // Sans fiche, les references (@dex…) n'existent pas : jet nu
      return (await sendRoll(cid, author, '1d20', label, audience)).total;
    }
  };
  const rollAll = async () => {
    let s = combat;
    for (const id of s.order) {
      const c = s.combatants[id]!;
      if (c.initiative !== null) continue;
      s = updateCombatant(s, id, { initiative: await rollFor(c) });
    }
    await save(s);
  };

  // ---------- Tours ----------
  const announceExpired = (
    expired: Array<{ combatantId: string; effect: { name: string } }>,
    s: CombatState,
  ) => {
    for (const x of expired) {
      const c = s.combatants[x.combatantId];
      if (!c) continue;
      const text = `${c.hidden ? 'Un combattant' : nameOf(c)} n’est plus « ${x.effect.name} ».`;
      toast.message(text);
      if (isGM && !c.hidden) sendSystem(cid, author, text).catch(() => {});
    }
  };
  const next = async () => {
    const r = nextTurn(combat);
    await save(r.state);
    announceExpired(r.expired, r.state);
    if (r.state.round !== combat.round) {
      sendSystem(cid, author, `Round ${r.state.round}`).catch(() => {});
    }
  };
  const focusToken = (c: Combatant) => {
    const t = c.tokenId ? tokenById.get(c.tokenId) : undefined;
    if (t && engine) engine.centerOn(t.x, t.y);
  };

  // ---------- Rendu ----------
  const visibleOrder = combat.order.filter((id) => isGM || !combat.combatants[id]?.hidden);
  const curC = cur ? combat.combatants[cur] : undefined;
  const myTurn = !!curC && curC.ownerIds.includes(uid) && combat.active;
  const sceneTokens = tokens.filter((t) => t.layer === 'token' && !inCombat(t.id));

  if (combat.order.length === 0 && !combat.active) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <p className="label-mono text-wax-400">Combat</p>
        {isGM ? (
          <>
            <p className="text-sm text-vellum-300">
              Ajoute les combattants, lance l’initiative, puis démarre le premier round.
            </p>
            <Button
              variant="primary"
              icon={<Swords className="h-4 w-4" />}
              disabled={!sceneTokens.length}
              onClick={() => addTokens(sceneTokens.map((t) => t.id))}
            >
              Ajouter les jetons de la scène
            </Button>
            <AddManual
              value={manual}
              onChange={setManual}
              onAdd={() => {
                safe(() =>
                  addCombatant({ ...EMPTY_COMBAT, sceneId }, nanoid(10), {
                    name: manual.trim().slice(0, 80),
                    tokenId: null,
                    actorId: null,
                    imageUrl: null,
                    initiative: null,
                    hidden: false,
                    ownerIds: [],
                    effects: [],
                    defeated: false,
                  }),
                );
                setManual('');
              }}
            />
          </>
        ) : (
          <p className="hatch border border-dashed border-night-600 px-4 py-8 text-center text-sm text-vellum-400">
            Aucun combat en cours. Les armes restent au fourreau.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="label-mono text-wax-400">Combat</p>
          <p className="whitespace-nowrap font-display text-2xl leading-none text-vellum-50">
            {combat.active ? (
              <>
                Round <span className="tabular-nums">{combat.round}</span>
              </>
            ) : (
              'En préparation'
            )}
          </p>
        </div>
        {isGM && (
          <div className="flex gap-1">
            {combat.active && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Tour précédent"
                onClick={() => save(prevTurn(combat))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )}
            {combat.active ? (
              <Button
                size="sm"
                variant="primary"
                icon={<ChevronRight className="h-3.5 w-3.5" />}
                onClick={next}
              >
                Tour suivant
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                icon={<Swords className="h-3.5 w-3.5" />}
                onClick={async () => {
                  await save(startCombat(combat));
                  sendSystem(cid, author, 'Le combat commence ! Round 1').catch(() => {});
                }}
              >
                Lancer le combat
              </Button>
            )}
          </div>
        )}
      </div>

      {myTurn && (
        <div className="cut-sm flex items-center justify-between gap-2 border-l-2 border-ochre-400 bg-ochre-400/12 px-3 py-2">
          <span className="text-sm text-vellum-50">C’est ton tour, {nameOf(curC!)} !</span>
          <Button
            size="sm"
            variant="primary"
            icon={<Flag className="h-3.5 w-3.5" />}
            onClick={() =>
              endOwnTurn(cid, combat)
                .then((r) => announceExpired(r.expired, r.state))
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Fin de mon tour
          </Button>
        </div>
      )}

      {isGM && Object.values(combat.combatants).some((c) => c.initiative === null) && (
        <Button size="sm" icon={<Dices className="h-3.5 w-3.5" />} onClick={rollAll}>
          Lancer les initiatives manquantes
        </Button>
      )}

      <ol className="flex flex-col">
        {visibleOrder.map((id, i) => {
          const c = combat.combatants[id]!;
          const active = combat.active && id === cur;
          const mine = c.ownerIds.includes(uid);
          return (
            <li
              key={id}
              className={cn(
                'border-l-2 border-t border-t-night-800',
                active ? 'border-l-ochre-400 bg-ochre-400/10' : 'border-l-transparent',
                c.defeated && 'opacity-45',
              )}
            >
              <div className="flex items-center gap-2 px-2 py-2">
                <span className="w-5 text-right font-mono text-[10px] text-vellum-400">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <button type="button" onClick={() => focusToken(c)} title="Centrer sur le jeton">
                  <Avatar name={nameOf(c)} src={imageOf(c)} size={30} color={mine ? me.color : undefined} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate text-sm', active ? 'text-vellum-50' : 'text-vellum-200')}>
                    {nameOf(c)}
                    {c.hidden && <EyeOff className="ml-1 inline h-3 w-3 text-vellum-400" />}
                    {c.defeated && <Skull className="ml-1 inline h-3 w-3 text-crimson-500" />}
                  </p>
                  {c.effects.length > 0 && (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {c.effects.map((e) => (
                        <span
                          key={e.id}
                          className="inline-flex items-center gap-1 bg-lapis-400/10 px-1.5 font-mono text-[10px] text-lapis-400"
                        >
                          {e.name}
                          {e.rounds !== null && <span className="text-vellum-400">{e.rounds}</span>}
                          {isGM && (
                            <button
                              type="button"
                              aria-label={`Retirer ${e.name}`}
                              onClick={() =>
                                save(
                                  updateCombatant(combat, id, {
                                    effects: c.effects.filter((x) => x.id !== e.id),
                                  }),
                                )
                              }
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <Initiative
                  value={c.initiative}
                  editable={isGM}
                  onSet={(v) => save(updateCombatant(combat, id, { initiative: v }))}
                  onRoll={
                    isGM || (mine && c.initiative === null && me.role === 'player')
                      ? async () => {
                          const v = await rollFor(c);
                          if (isGM) await save(updateCombatant(combat, id, { initiative: v }));
                          else
                            await setOwnInitiative(cid, combat, id, v).catch((e) =>
                              toast.error(errorMessage(e)),
                            );
                        }
                      : undefined
                  }
                  label={nameOf(c)}
                />
                {isGM && (
                  <Menu>
                    <MenuTrigger asChild>
                      <button
                        type="button"
                        className="p-1 text-vellum-400 hover:text-vellum-50"
                        aria-label={`Actions pour ${nameOf(c)}`}
                      >
                        <Sparkles className="h-4 w-4" />
                      </button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem icon={<Plus />} onSelect={() => setEffectFor(id)}>
                        Ajouter un effet…
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem
                        icon={<Skull />}
                        onSelect={() => save(updateCombatant(combat, id, { defeated: !c.defeated }))}
                      >
                        {c.defeated ? 'Relever' : 'Hors de combat'}
                      </MenuItem>
                      {(c.tokenId || c.actorId) && (
                        <MenuItem
                          icon={c.hidden ? <Eye /> : <EyeOff />}
                          onSelect={() =>
                            save(
                              updateCombatant(combat, id, {
                                hidden: !c.hidden,
                                name: nameOf(c),
                                imageUrl: imageOf(c),
                              }),
                            )
                          }
                        >
                          {c.hidden ? 'Révéler aux joueurs' : 'Cacher aux joueurs'}
                        </MenuItem>
                      )}
                      <MenuItem icon={<Trash2 />} danger onSelect={() => save(removeCombatant(combat, id))}>
                        Retirer du combat
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {isGM && (
        <div className="flex flex-col gap-2 border-t border-night-700 pt-3">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={<UserPlus className="h-3.5 w-3.5" />}
              disabled={!selectedId || inCombat(selectedId)}
              onClick={() => selectedId && addTokens([selectedId])}
            >
              Jeton sélectionné
            </Button>
            <Button
              size="sm"
              icon={<Swords className="h-3.5 w-3.5" />}
              disabled={!sceneTokens.length}
              onClick={() => addTokens(sceneTokens.map((t) => t.id))}
            >
              Tous les jetons
            </Button>
          </div>
          <AddManual
            value={manual}
            onChange={setManual}
            onAdd={() => {
              safe(() =>
                addCombatant(combat, nanoid(10), {
                  name: manual.trim().slice(0, 80),
                  tokenId: null,
                  actorId: null,
                  imageUrl: null,
                  initiative: null,
                  hidden: false,
                  ownerIds: [],
                  effects: [],
                  defeated: false,
                }),
              );
              setManual('');
            }}
          />
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              await clearCombat(cid).catch((e) => toast.error(errorMessage(e)));
              if (combat.active) sendSystem(cid, author, 'Fin du combat.').catch(() => {});
            }}
          >
            Terminer le combat
          </Button>
        </div>
      )}
      <EffectDialog
        open={effectFor !== null}
        onOpenChange={(o) => !o && setEffectFor(null)}
        target={effectFor ? nameOf(combat.combatants[effectFor] ?? ({ name: '' } as Combatant)) : ''}
        onAdd={(name, rounds) => {
          const id = effectFor;
          const c = id ? combat.combatants[id] : undefined;
          if (!id || !c) return;
          safe(() =>
            updateCombatant(combat, id, {
              effects: [...c.effects, { id: nanoid(6), name: name.slice(0, 40), rounds }].slice(0, 12),
            }),
          );
        }}
      />
    </div>
  );
}

function EffectDialog({
  open,
  onOpenChange,
  target,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: string;
  onAdd: (name: string, rounds: number | null) => void;
}) {
  const [name, setName] = useState('');
  const [rounds, setRounds] = useState('1');
  const n = Number.parseInt(rounds, 10);
  const submit = () => {
    if (!name.trim()) return;
    onAdd(name.trim(), Number.isFinite(n) && n > 0 ? n : null);
    onOpenChange(false);
    setName('');
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Effet sur ${target}`}
      description="La durée se décompte à la fin de chaque tour du porteur."
      footer={
        <Button variant="primary" disabled={!name.trim()} onClick={submit}>
          Appliquer
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1">
          {TOKEN_CONDITIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setName(c)}
              className={cn(
                'px-2 py-1 font-mono text-[11px]',
                name === c ? 'bg-lapis-400/20 text-lapis-400' : 'text-vellum-400 hover:text-vellum-50',
              )}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l’effet"
            aria-label="Nom de l’effet"
            maxLength={40}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          <Input
            type="number"
            min={0}
            value={rounds}
            onChange={(e) => setRounds(e.target.value)}
            aria-label="Durée en rounds"
            placeholder="∞"
          />
        </div>
        <p className="text-xs text-vellum-400">Durée vide ou 0 : jusqu’à ce que le MJ retire l’effet.</p>
      </div>
    </Dialog>
  );
}

function AddManual({
  value,
  onChange,
  onAdd,
}: {
  value: string;
  onChange: (v: string) => void;
  onAdd: () => void;
}) {
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onAdd();
      }}
    >
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Combattant sans jeton"
        aria-label="Nom du combattant"
        className="h-9 text-sm"
      />
      <Button size="sm" type="submit" disabled={!value.trim()} icon={<Plus className="h-3.5 w-3.5" />}>
        Ajouter
      </Button>
    </form>
  );
}

function Initiative({
  value,
  editable,
  onSet,
  onRoll,
  label,
}: {
  value: number | null;
  editable: boolean;
  onSet: (v: number | null) => void;
  onRoll?: () => void;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (editable) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="number"
          aria-label={`Initiative de ${label}`}
          value={draft ?? (value === null ? '' : String(value))}
          placeholder="—"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft === null) return;
            const n = draft.trim() === '' ? null : Number(draft);
            setDraft(null);
            if (n === null || Number.isFinite(n)) onSet(n);
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="h-8 w-12 bg-night-950/60 text-center font-display text-lg text-vellum-50 shadow-[inset_0_-1px_0_var(--color-night-600)] outline-none focus:shadow-[inset_0_-2px_0_var(--color-wax-400)]"
        />
        {onRoll && value === null && (
          <button
            type="button"
            onClick={onRoll}
            aria-label={`Lancer l’initiative de ${label}`}
            className="cut-sm flex h-7 w-7 items-center justify-center bg-night-800 text-wax-400 hover:bg-wax-500 hover:text-vellum-50"
          >
            <Dices className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }
  if (value === null && onRoll) {
    return (
      <Button size="sm" variant="outline" icon={<Dices className="h-3.5 w-3.5" />} onClick={onRoll}>
        Initiative
      </Button>
    );
  }
  return (
    <span className="w-10 text-center font-display text-xl tabular-nums text-vellum-50">{value ?? '—'}</span>
  );
}
