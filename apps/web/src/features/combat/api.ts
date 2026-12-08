import {
  type CombatState,
  currentId,
  EMPTY_COMBAT,
  nextTurn,
  normalizeCombat,
  sortOrder,
  type TurnResult,
} from '@onlineboard/engine';
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const combatRef = (cid: string) => doc(db, 'campaigns', cid, 'combat', 'current');

export function subscribeCombat(cid: string, cb: (s: CombatState) => void, onError: (e: Error) => void) {
  return onSnapshot(combatRef(cid), (snap) => cb(normalizeCombat(snap.data())), onError);
}

/** Les combattants caches ne transportent ni nom ni image (le MJ les retrouve via le jeton / la fiche). */
function stored(s: CombatState) {
  const combatants: Record<string, unknown> = {};
  for (const [id, c] of Object.entries(s.combatants)) {
    combatants[id] = c.hidden ? { ...c, name: '', imageUrl: null } : c;
  }
  return JSON.parse(JSON.stringify({ ...s, combatants })) as Record<string, unknown>;
}

/** Ecriture complete (MJ). */
export function saveCombat(cid: string, s: CombatState) {
  return setDoc(combatRef(cid), { ...stored(s), updatedAt: serverTimestamp() });
}

export function clearCombat(cid: string) {
  return deleteDoc(combatRef(cid));
}

/** Joueur : initiative de son propre combattant. */
export function setOwnInitiative(cid: string, s: CombatState, id: string, value: number) {
  const combatants = { ...s.combatants, [id]: { ...s.combatants[id]!, initiative: value } };
  const cur = currentId(s);
  const order = sortOrder(combatants, s.order);
  const turn = cur ? Math.max(0, order.indexOf(cur)) : 0;
  return updateDoc(combatRef(cid), {
    [`combatants.${id}.initiative`]: value,
    order,
    turn,
    lastActor: id,
    updatedAt: serverTimestamp(),
  });
}

/** Joueur : fin de son tour (ses effets sont decomptes). */
export async function endOwnTurn(cid: string, s: CombatState): Promise<TurnResult> {
  const cur = currentId(s);
  const r = nextTurn(s);
  if (!cur) return r;
  await updateDoc(combatRef(cid), {
    turn: r.state.turn,
    round: r.state.round,
    [`combatants.${cur}.effects`]: JSON.parse(JSON.stringify(r.state.combatants[cur]?.effects ?? [])),
    lastActor: cur,
    updatedAt: serverTimestamp(),
  });
  return r;
}

export { EMPTY_COMBAT };
