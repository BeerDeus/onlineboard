import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

const card = (id: string) => ({ id, name: `Carte ${id}`, text: '', imageUrl: null });
const deck = (pub = true, drawn: string[] = [], discard: string[] = []) => ({
  name: 'Tarot',
  cards: ['a', 'b', 'c', 'd'].map(card),
  cardIds: ['a', 'b', 'c', 'd'],
  drawn,
  discard,
  public: pub,
  backUrl: null,
  updatedAt: serverTimestamp(),
});
const table = (pub: boolean) => ({
  name: pub ? 'Rencontres' : 'Secrets',
  formula: null,
  start: 1,
  rows: [{ id: 'r', weight: 1, text: 'Un loup' }],
  public: pub,
  folder: '',
  updatedAt: serverTimestamp(),
});

async function seed() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), {
      ownerId: 'gm',
      memberIds: ['gm', 'p1', 'p2', 's1'],
      status: 'live',
    });
    for (const [uid, role] of [
      ['gm', 'gm'],
      ['p1', 'player'],
      ['p2', 'player'],
      ['s1', 'spectator'],
    ]) {
      await setDoc(doc(db, 'campaigns', CID, 'members', uid!), { role });
    }
    const now = new Date();
    await setDoc(doc(db, 'campaigns', CID, 'rollTables', 'pub'), { ...table(true), updatedAt: now });
    await setDoc(doc(db, 'campaigns', CID, 'rollTables', 'gm'), { ...table(false), updatedAt: now });
    await setDoc(doc(db, 'campaigns', CID, 'decks', 'd1'), { ...deck(true, ['b'], []), updatedAt: now });
    await setDoc(doc(db, 'campaigns', CID, 'decks', 'd1', 'hands', 'p2'), { cards: ['b'] });
    await setDoc(doc(db, 'campaigns', CID, 'decks', 'priv'), { ...deck(false), updatedAt: now });
  });
}

const deckRef = (uid: string, id = 'd1') => doc(fs(env, uid), 'campaigns', CID, 'decks', id);
const handRef = (uid: string, owner: string, id = 'd1') =>
  doc(fs(env, uid), 'campaigns', CID, 'decks', id, 'hands', owner);

describe('tables aleatoires', () => {
  beforeEach(seed);
  it('joueurs : tables publiques seulement, ecriture MJ', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'rollTables');
    await assertSucceeds(getDocs(col('gm')));
    await assertSucceeds(getDocs(query(col('p1'), where('public', '==', true))));
    await assertFails(getDocs(col('p1')));
    await assertFails(getDoc(doc(col('p1'), 'gm')));
    await assertSucceeds(setDoc(doc(col('gm'), 'n'), table(true)));
    await assertFails(setDoc(doc(col('p1'), 'n'), table(true)));
    await assertFails(setDoc(doc(col('gm'), 'n'), { ...table(true), rows: 'x' }));
  });
});

describe('paquets de cartes', () => {
  beforeEach(seed);

  it('le MJ gere les paquets ; ids coherents', async () => {
    await assertSucceeds(setDoc(deckRef('gm', 'n'), deck()));
    await assertFails(setDoc(deckRef('gm', 'n'), { ...deck(), drawn: ['zz'] }));
    await assertFails(setDoc(deckRef('gm', 'n'), { ...deck(), discard: ['a'] }));
    await assertFails(setDoc(deckRef('p1', 'n'), deck()));
    await assertSucceeds(setDoc(handRef('gm', 'p1'), { cards: ['b'] }));
  });

  it('un joueur pioche dans un paquet public vers sa main', async () => {
    const db = fs(env, 'p1');
    const b = writeBatch(db);
    b.update(doc(db, 'campaigns', CID, 'decks', 'd1'), { drawn: ['b', 'c'], updatedAt: serverTimestamp() });
    b.set(doc(db, 'campaigns', CID, 'decks', 'd1', 'hands', 'p1'), { cards: ['c'] });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(handRef('p1', 'p1')));
    await assertFails(getDoc(handRef('p1', 'p2')));
  });

  it('pas de pioche sans main, ni de vol de carte, ni de paquet prive', async () => {
    await assertFails(updateDoc(deckRef('p1'), { drawn: ['b', 'c'], updatedAt: serverTimestamp() }));
    // Prendre la carte b deja dans la main de p2
    await assertFails(setDoc(handRef('p1', 'p1'), { cards: ['b'] }));
    // Main d'un autre
    const db = fs(env, 'p1');
    const b = writeBatch(db);
    b.update(doc(db, 'campaigns', CID, 'decks', 'd1'), { drawn: ['b', 'c'], updatedAt: serverTimestamp() });
    b.set(doc(db, 'campaigns', CID, 'decks', 'd1', 'hands', 'p2'), { cards: ['b', 'c'] });
    await assertFails(b.commit());
    const b2 = writeBatch(db);
    b2.update(doc(db, 'campaigns', CID, 'decks', 'priv'), { drawn: ['a'], updatedAt: serverTimestamp() });
    b2.set(doc(db, 'campaigns', CID, 'decks', 'priv', 'hands', 'p1'), { cards: ['a'] });
    await assertFails(b2.commit());
    // Spectateur
    const s = fs(env, 's1');
    const b3 = writeBatch(s);
    b3.update(doc(s, 'campaigns', CID, 'decks', 'd1'), { drawn: ['b', 'd'], updatedAt: serverTimestamp() });
    b3.set(doc(s, 'campaigns', CID, 'decks', 'd1', 'hands', 's1'), { cards: ['d'] });
    await assertFails(b3.commit());
  });

  it('un joueur defausse depuis sa main seulement', async () => {
    const db = fs(env, 'p2');
    const b = writeBatch(db);
    b.update(doc(db, 'campaigns', CID, 'decks', 'd1'), { discard: ['b'], updatedAt: serverTimestamp() });
    b.set(doc(db, 'campaigns', CID, 'decks', 'd1', 'hands', 'p2'), { cards: [] });
    await assertSucceeds(b.commit());
    // p1 ne peut pas defausser une carte qu'il n'a pas
    await env.withSecurityRulesDisabled(async (ctx) => {
      const g = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(g, 'campaigns', CID, 'decks', 'd1'), {
        ...deck(true, ['b', 'c'], []),
        updatedAt: new Date(),
      });
      await setDoc(doc(g, 'campaigns', CID, 'decks', 'd1', 'hands', 'p2'), { cards: ['b', 'c'] });
      await setDoc(doc(g, 'campaigns', CID, 'decks', 'd1', 'hands', 'p1'), { cards: [] });
    });
    const p1 = fs(env, 'p1');
    const b2 = writeBatch(p1);
    b2.update(doc(p1, 'campaigns', CID, 'decks', 'd1'), { discard: ['c'], updatedAt: serverTimestamp() });
    b2.set(doc(p1, 'campaigns', CID, 'decks', 'd1', 'hands', 'p1'), { cards: [] });
    await assertFails(b2.commit());
    // Retirer une carte de sa main sans la defausser : refuse
    await assertFails(setDoc(handRef('p2', 'p2'), { cards: ['b'] }));
  });
});

describe('macros', () => {
  beforeEach(seed);
  const macro = (owner: string, slot: number | null = 0) => ({
    ownerId: owner,
    name: 'Attaque',
    command: '/r 1d20+5',
    slot,
    createdAt: serverTimestamp(),
  });
  it('chacun ses macros', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'macros');
    const ref = await assertSucceeds(addDoc(col('p1'), macro('p1')));
    await assertFails(addDoc(col('p1'), macro('p2')));
    await assertFails(addDoc(col('p1'), macro('p1', 10)));
    await assertFails(addDoc(collection(fs(env, 'stranger'), 'campaigns', CID, 'macros'), macro('stranger')));
    await assertSucceeds(getDocs(query(col('p1'), where('ownerId', '==', 'p1'))));
    await assertFails(getDocs(query(col('p2'), where('ownerId', '==', 'p1'))));
    await assertSucceeds(getDoc(doc(col('gm'), ref.id)));
    await assertFails(getDoc(doc(col('p2'), ref.id)));
    await assertSucceeds(updateDoc(doc(col('p1'), ref.id), { slot: 3 }));
    await assertFails(updateDoc(doc(col('p2'), ref.id), { slot: 4 }));
  });
});

describe('chat : tirages et cartes', () => {
  beforeEach(seed);
  const msg = (kind: string, extra: Record<string, unknown> = {}) => ({
    authorId: 'p1',
    authorName: 'Alice',
    color: '#e9b949',
    kind,
    text: 'Un loup',
    roll: null,
    visibleTo: ['*'],
    whisperNames: [],
    createdAt: serverTimestamp(),
    ...extra,
  });
  it('kinds draw / card avec titre et image', async () => {
    const col = collection(fs(env, 'p1'), 'campaigns', CID, 'chat');
    await assertSucceeds(addDoc(col, msg('draw', { title: 'Rencontres' })));
    await assertSucceeds(addDoc(col, msg('card', { title: 'Tarot', imageUrl: 'https://x.test/c.png' })));
    await assertFails(addDoc(col, msg('other')));
    await assertFails(addDoc(col, msg('card', { title: 5 })));
    await assertFails(addDoc(col, msg('card', { extra: 1 })));
  });
});
