/**
 * Tracker de combat : ordre d'initiative, tours, rounds, effets a duree.
 *
 * Les combattants sont stockes par identifiant (les regles Firestore peuvent ainsi
 * verifier qu'un joueur ne touche qu'a son propre combattant) et `order` fixe l'ordre.
 * Les durees d'effets sont decomptees a la FIN du tour de celui qui les porte.
 */

export interface CombatEffect {
  id: string;
  name: string;
  /** Rounds restants ; null = jusqu'a retrait manuel. */
  rounds: number | null;
}

export interface Combatant {
  name: string;
  tokenId: string | null;
  actorId: string | null;
  imageUrl: string | null;
  initiative: number | null;
  /** Invisible des joueurs (nom et image ne sont alors pas stockes). */
  hidden: boolean;
  ownerIds: string[];
  effects: CombatEffect[];
  defeated: boolean;
}

export interface CombatState {
  active: boolean;
  sceneId: string | null;
  round: number;
  /** Index dans `order` du combattant dont c'est le tour. */
  turn: number;
  order: string[];
  combatants: Record<string, Combatant>;
  /** Dernier combattant modifie par un joueur (controle par les regles). */
  lastActor: string | null;
}

export const EMPTY_COMBAT: CombatState = {
  active: false,
  sceneId: null,
  round: 0,
  turn: 0,
  order: [],
  combatants: {},
  lastActor: null,
};

export const COMBAT_LIMITS = { combatants: 60, effects: 12 } as const;

/** Tri par initiative decroissante (sans initiative en dernier), puis par nom. */
export function sortOrder(combatants: Record<string, Combatant>, order?: readonly string[]): string[] {
  const ids = order ? order.filter((id) => combatants[id]) : Object.keys(combatants);
  for (const id of Object.keys(combatants)) if (!ids.includes(id)) ids.push(id);
  return [...ids].sort((a, b) => {
    const ia = combatants[a]!.initiative;
    const ib = combatants[b]!.initiative;
    if (ia === null && ib === null) return 0;
    if (ia === null) return 1;
    if (ib === null) return -1;
    return ib - ia;
  });
}

export function currentId(s: CombatState): string | null {
  return s.order[s.turn] ?? null;
}

/** Recalcule l'ordre en gardant la main au meme combattant. */
function reorder(s: CombatState, combatants: Record<string, Combatant>): CombatState {
  const cur = currentId(s);
  const order = sortOrder(combatants, s.order);
  let turn = cur ? order.indexOf(cur) : 0;
  if (turn < 0) turn = Math.min(s.turn, Math.max(0, order.length - 1));
  return { ...s, combatants, order, turn };
}

export function addCombatant(s: CombatState, id: string, c: Combatant): CombatState {
  if (s.combatants[id]) return s;
  if (Object.keys(s.combatants).length >= COMBAT_LIMITS.combatants) {
    throw new Error('Trop de combattants (60 au plus).');
  }
  return reorder(s, { ...s.combatants, [id]: c });
}

export function removeCombatant(s: CombatState, id: string): CombatState {
  if (!s.combatants[id]) return s;
  const idx = s.order.indexOf(id);
  const { [id]: _gone, ...rest } = s.combatants;
  const order = s.order.filter((x) => x !== id);
  let turn = s.turn;
  if (idx >= 0 && idx < s.turn) turn -= 1;
  if (turn >= order.length) turn = 0;
  return { ...s, combatants: rest, order, turn: Math.max(0, turn) };
}

export function updateCombatant(s: CombatState, id: string, patch: Partial<Combatant>): CombatState {
  const c = s.combatants[id];
  if (!c) return s;
  const next = { ...s.combatants, [id]: { ...c, ...patch } };
  return 'initiative' in patch ? reorder(s, next) : { ...s, combatants: next };
}

/** Lance le combat : round 1, au premier combattant actif. */
export function startCombat(s: CombatState): CombatState {
  const order = sortOrder(s.combatants, s.order);
  const first = order.findIndex((id) => !s.combatants[id]!.defeated);
  return { ...s, active: true, order, round: 1, turn: Math.max(0, first) };
}

export interface TurnResult {
  state: CombatState;
  /** Effets arrives a expiration (fin du tour de leur porteur). */
  expired: Array<{ combatantId: string; effect: CombatEffect }>;
}

/** Decompte les effets d'un combattant (fin de son tour). */
export function tickEffects(c: Combatant): { combatant: Combatant; expired: CombatEffect[] } {
  const expired: CombatEffect[] = [];
  const effects: CombatEffect[] = [];
  for (const e of c.effects) {
    if (e.rounds === null) {
      effects.push(e);
      continue;
    }
    const rounds = e.rounds - 1;
    if (rounds <= 0) expired.push(e);
    else effects.push({ ...e, rounds });
  }
  return { combatant: { ...c, effects }, expired };
}

/** Passe au combattant suivant (les vaincus sont sautes), nouveau round en bout de liste. */
export function nextTurn(s: CombatState): TurnResult {
  if (!s.active || s.order.length === 0) return { state: s, expired: [] };
  const cur = currentId(s);
  let combatants = s.combatants;
  let expired: TurnResult['expired'] = [];
  if (cur && combatants[cur]) {
    const t = tickEffects(combatants[cur]!);
    combatants = { ...combatants, [cur]: t.combatant };
    expired = t.expired.map((effect) => ({ combatantId: cur, effect }));
  }
  let turn = s.turn;
  let round = s.round;
  for (let i = 0; i < s.order.length; i++) {
    turn += 1;
    if (turn >= s.order.length) {
      turn = 0;
      round += 1;
    }
    if (!combatants[s.order[turn]!]?.defeated) break;
  }
  return { state: { ...s, combatants, turn, round }, expired };
}

/** Revient au combattant precedent (sans restaurer les durees). */
export function prevTurn(s: CombatState): CombatState {
  if (!s.active || s.order.length === 0) return s;
  let turn = s.turn;
  let round = s.round;
  for (let i = 0; i < s.order.length; i++) {
    turn -= 1;
    if (turn < 0) {
      if (round <= 1) return s;
      turn = s.order.length - 1;
      round -= 1;
    }
    if (!s.combatants[s.order[turn]!]?.defeated) break;
  }
  return { ...s, turn, round };
}

export function endCombat(): CombatState {
  return { ...EMPTY_COMBAT };
}

/** Expression d'initiative du systeme (repli : 1d20 + @initiative si le champ existe). */
export function initiativeExpression(
  system: { initiative?: string | null; fields: Array<{ id: string }> } | null,
): string {
  if (system?.initiative?.trim()) return system.initiative.trim();
  if (system?.fields.some((f) => f.id === 'initiative')) return '1d20 + @initiative';
  return '1d20';
}

/** Lecture tolerante (document Firestore partiel ou ancien). */
export function normalizeCombat(raw: unknown): CombatState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_COMBAT };
  const r = raw as Partial<CombatState>;
  const combatants: Record<string, Combatant> = {};
  for (const [id, c] of Object.entries(r.combatants ?? {})) {
    if (!c || typeof c !== 'object') continue;
    combatants[id] = {
      name: typeof c.name === 'string' ? c.name : '',
      tokenId: c.tokenId ?? null,
      actorId: c.actorId ?? null,
      imageUrl: c.imageUrl ?? null,
      initiative: typeof c.initiative === 'number' ? c.initiative : null,
      hidden: c.hidden === true,
      ownerIds: Array.isArray(c.ownerIds) ? c.ownerIds : [],
      effects: Array.isArray(c.effects) ? c.effects : [],
      defeated: c.defeated === true,
    };
  }
  const order = (Array.isArray(r.order) ? r.order : []).filter((id) => combatants[id]);
  for (const id of Object.keys(combatants)) if (!order.includes(id)) order.push(id);
  return {
    active: r.active === true,
    sceneId: r.sceneId ?? null,
    round: typeof r.round === 'number' ? r.round : 0,
    turn: typeof r.turn === 'number' && r.turn >= 0 && r.turn < Math.max(1, order.length) ? r.turn : 0,
    order,
    combatants,
    lastActor: r.lastActor ?? null,
  };
}
