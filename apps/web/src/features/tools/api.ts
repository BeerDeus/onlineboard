import { type Card, type DeckState, drawCards, type RollTable } from '@onlineboard/engine';
import type { DeckDoc, Hand, Macro, RollTableDoc, WithId } from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { type Audience, type Author, PUBLIC } from '../table/api';

const tablesCol = (cid: string) => collection(db, 'campaigns', cid, 'rollTables');
const decksCol = (cid: string) => collection(db, 'campaigns', cid, 'decks');
const handRef = (cid: string, did: string, uid: string) =>
  doc(db, 'campaigns', cid, 'decks', did, 'hands', uid);
const macrosCol = (cid: string) => collection(db, 'campaigns', cid, 'macros');
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'fr');

// ======================= Tables =======================

export function subscribeTables(
  cid: string,
  isGM: boolean,
  cb: (l: WithId<RollTableDoc>[]) => void,
  onError: (e: Error) => void,
) {
  const q = isGM ? tablesCol(cid) : query(tablesCol(cid), where('public', '==', true));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as RollTableDoc) })).sort(byName)),
    onError,
  );
}

export type TableInput = Omit<RollTableDoc, 'updatedAt'>;

function cleanTable(t: TableInput) {
  return {
    name: t.name.trim().slice(0, 80) || 'Table',
    formula: t.formula?.trim() ? t.formula.trim().slice(0, 200) : null,
    start: Math.trunc(Number.isFinite(t.start) ? t.start : 1),
    rows: t.rows.slice(0, 500).map((r) => ({
      id: r.id,
      weight: Math.max(1, Math.trunc(r.weight || 1)),
      text: r.text.slice(0, 1000),
    })),
    public: t.public,
    folder: t.folder.trim().slice(0, 60),
    updatedAt: serverTimestamp(),
  };
}

export async function saveTable(cid: string, id: string | null, t: TableInput) {
  if (id) {
    await setDoc(doc(tablesCol(cid), id), cleanTable(t));
    return id;
  }
  return (await addDoc(tablesCol(cid), cleanTable(t))).id;
}

export function deleteTable(cid: string, id: string) {
  return deleteDoc(doc(tablesCol(cid), id));
}

export const asRollTable = (t: RollTableDoc): RollTable => ({
  name: t.name,
  formula: t.formula,
  start: t.start,
  rows: t.rows,
});

// ======================= Paquets =======================

export function subscribeDecks(cid: string, cb: (l: WithId<DeckDoc>[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    decksCol(cid),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as DeckDoc) })).sort(byName)),
    onError,
  );
}

export function subscribeHand(
  cid: string,
  did: string,
  uid: string,
  cb: (h: Hand) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    handRef(cid, did, uid),
    (s) => cb((s.data() as Hand | undefined) ?? { cards: [] }),
    onError,
  );
}

/** MJ : toutes les mains d'un paquet. */
export function subscribeHands(
  cid: string,
  did: string,
  cb: (l: WithId<Hand>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    collection(db, 'campaigns', cid, 'decks', did, 'hands'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Hand) }))),
    onError,
  );
}

export type DeckInput = Pick<DeckDoc, 'name' | 'cards' | 'public' | 'backUrl'>;

function cleanCards(cards: Card[]) {
  return cards.slice(0, 300).map((c) => ({
    id: c.id,
    name: c.name.trim().slice(0, 80) || 'Carte',
    text: c.text.slice(0, 1000),
    imageUrl: c.imageUrl,
  }));
}

export async function createDeck(cid: string, d: DeckInput) {
  const cards = cleanCards(d.cards);
  const r = await addDoc(decksCol(cid), {
    name: d.name.trim().slice(0, 80) || 'Paquet',
    cards,
    cardIds: cards.map((c) => c.id),
    drawn: [],
    discard: [],
    public: d.public,
    backUrl: d.backUrl,
    updatedAt: serverTimestamp(),
  });
  return r.id;
}

/** MJ : modifie le contenu ; les cartes supprimees sortent aussi des listes tirees / defaussees. */
export function updateDeck(cid: string, id: string, current: DeckDoc, d: DeckInput) {
  const cards = cleanCards(d.cards);
  const ids = new Set(cards.map((c) => c.id));
  return updateDoc(doc(decksCol(cid), id), {
    name: d.name.trim().slice(0, 80) || 'Paquet',
    cards,
    cardIds: cards.map((c) => c.id),
    drawn: current.drawn.filter((x) => ids.has(x)),
    discard: current.discard.filter((x) => ids.has(x)),
    public: d.public,
    backUrl: d.backUrl,
    updatedAt: serverTimestamp(),
  });
}

async function deleteHands(cid: string, did: string) {
  const snap = await getDocs(collection(db, 'campaigns', cid, 'decks', did, 'hands'));
  const b = writeBatch(db);
  for (const d of snap.docs) b.delete(d.ref);
  if (!snap.empty) await b.commit();
}

export async function deleteDeck(cid: string, id: string) {
  await deleteHands(cid, id);
  await deleteDoc(doc(decksCol(cid), id));
}

/** MJ : toutes les cartes reviennent dans la pioche (mains videes). */
export async function resetDeck(cid: string, id: string) {
  await deleteHands(cid, id);
  await updateDoc(doc(decksCol(cid), id), { drawn: [], discard: [], updatedAt: serverTimestamp() });
}

/** MJ : la defausse retourne dans la pioche. */
export function reshuffleDiscard(cid: string, id: string, d: DeckDoc) {
  const back = new Set(d.discard);
  return updateDoc(doc(decksCol(cid), id), {
    drawn: d.drawn.filter((x) => !back.has(x)),
    discard: [],
    updatedAt: serverTimestamp(),
  });
}

const deckState = (d: DeckDoc): DeckState => ({ cards: d.cards, drawn: d.drawn, discard: d.discard });

/**
 * Pioche `n` cartes au hasard dans la main de `uid` (le MJ peut distribuer a n'importe qui).
 * Transaction : deux pioches simultanees ne peuvent pas tirer la meme carte.
 */
export function drawToHand(cid: string, did: string, uid: string, n = 1): Promise<Card[]> {
  return runTransaction(db, async (tx) => {
    const ref = doc(decksCol(cid), did);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Paquet introuvable.');
    const deck = snap.data() as DeckDoc;
    const hand = await tx.get(handRef(cid, did, uid));
    const cards = ((hand.data() as Hand | undefined)?.cards ?? []).slice();
    const r = drawCards(deckState(deck), Math.min(n, 5, 60 - cards.length));
    if (!r.cards.length) throw new Error(cards.length >= 60 ? 'Main pleine.' : 'La pioche est vide.');
    tx.update(ref, { drawn: r.state.drawn, updatedAt: serverTimestamp() });
    tx.set(handRef(cid, did, uid), { cards: [...cards, ...r.cards.map((c) => c.id)] });
    return r.cards;
  });
}

/** Defausse (ou joue) des cartes de la main de `uid`. */
export function discardFromHand(cid: string, did: string, uid: string, cardIds: string[]) {
  return runTransaction(db, async (tx) => {
    const ref = doc(decksCol(cid), did);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Paquet introuvable.');
    const deck = snap.data() as DeckDoc;
    const hand = await tx.get(handRef(cid, did, uid));
    const cards = (hand.data() as Hand | undefined)?.cards ?? [];
    const out = cardIds.filter((x) => cards.includes(x) && !deck.discard.includes(x));
    if (!out.length) return;
    tx.update(ref, { discard: [...deck.discard, ...out], updatedAt: serverTimestamp() });
    tx.set(handRef(cid, did, uid), { cards: cards.filter((x) => !out.includes(x)) });
  });
}

// ======================= Macros =======================

export function subscribeMacros(
  cid: string,
  uid: string,
  cb: (l: WithId<Macro>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    query(macrosCol(cid), where('ownerId', '==', uid)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Macro) })).sort(byName)),
    onError,
  );
}

export type MacroInput = Pick<Macro, 'name' | 'command' | 'slot'>;

export async function saveMacro(
  cid: string,
  uid: string,
  id: string | null,
  m: MacroInput,
  all: WithId<Macro>[],
) {
  const data = {
    name: m.name.trim().slice(0, 40) || 'Macro',
    command: m.command.trim().slice(0, 500),
    slot: m.slot,
  };
  const b = writeBatch(db);
  // Un emplacement n'accueille qu'une macro : l'ancienne est decrochee
  if (m.slot !== null) {
    for (const o of all)
      if (o.slot === m.slot && o.id !== id) b.update(doc(macrosCol(cid), o.id), { slot: null });
  }
  if (id) b.update(doc(macrosCol(cid), id), data);
  else b.set(doc(macrosCol(cid)), { ...data, ownerId: uid, createdAt: serverTimestamp() });
  await b.commit();
}

export function setMacroSlot(cid: string, id: string, slot: number | null, all: WithId<Macro>[]) {
  const b = writeBatch(db);
  if (slot !== null) {
    for (const o of all)
      if (o.slot === slot && o.id !== id) b.update(doc(macrosCol(cid), o.id), { slot: null });
  }
  b.update(doc(macrosCol(cid), id), { slot });
  return b.commit();
}

export function deleteMacro(cid: string, id: string) {
  return deleteDoc(doc(macrosCol(cid), id));
}

// ======================= Chat =======================

function audienceOf(author: Author, a: Audience) {
  if (a.visibleTo.includes('*')) return PUBLIC;
  return { visibleTo: [...new Set([author.uid, ...a.visibleTo])], whisperNames: a.whisperNames };
}

export function sendDraw(
  cid: string,
  author: Author,
  title: string,
  text: string,
  audience: Audience = PUBLIC,
) {
  const a = audienceOf(author, audience);
  return addDoc(collection(db, 'campaigns', cid, 'chat'), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'draw',
    title: title.slice(0, 120),
    text: text.slice(0, 2000),
    roll: null,
    visibleTo: a.visibleTo,
    whisperNames: a.whisperNames,
    createdAt: serverTimestamp(),
  });
}

export function sendCard(cid: string, author: Author, deckName: string, card: Card, verb: string) {
  return addDoc(collection(db, 'campaigns', cid, 'chat'), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'card',
    title: `${verb} · ${deckName}`.slice(0, 120),
    text: `${card.name}${card.text ? `\n${card.text}` : ''}`.slice(0, 2000),
    imageUrl: card.imageUrl,
    roll: null,
    visibleTo: ['*'],
    whisperNames: [],
    createdAt: serverTimestamp(),
  });
}

export function sendEmote(cid: string, author: Author, text: string) {
  return addDoc(collection(db, 'campaigns', cid, 'chat'), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'text',
    title: 'emote',
    text: text.slice(0, 2000),
    roll: null,
    visibleTo: ['*'],
    whisperNames: [],
    createdAt: serverTimestamp(),
  });
}

/** Suppression complete (campagne supprimee). */
export async function purgeTools(cid: string) {
  const decks = await getDocs(decksCol(cid));
  for (const d of decks.docs) await deleteDeck(cid, d.id);
  for (const c of [tablesCol(cid), macrosCol(cid)]) {
    const snap = await getDocs(c);
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = writeBatch(db);
      for (const d of snap.docs.slice(i, i + 400)) b.delete(d.ref);
      await b.commit();
    }
  }
}
