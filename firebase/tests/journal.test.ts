import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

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
      await setDoc(doc(db, 'campaigns', CID, 'members', uid), { role });
    }
    await setDoc(doc(db, 'campaigns', CID, 'journal', 'secret'), {
      ...entry('gm', 'page', [], []),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

const entry = (uid: string, kind = 'page', readers: string[] = ['*'], ownerIds: string[] = []) => ({
  title: 'La crypte',
  kind,
  folder: '',
  imageUrl: null,
  content: 'Texte',
  readers,
  ownerIds,
  createdBy: uid,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const col = (db: Firestore) => collection(db, 'campaigns', CID, 'journal');

describe('journal', () => {
  beforeEach(seed);

  it('le MJ cree des pages ; un joueur seulement des notes a lui', async () => {
    await assertSucceeds(addDoc(col(fs(env, 'gm')), entry('gm')));
    await assertFails(addDoc(col(fs(env, 'p1')), entry('p1')));
    await assertSucceeds(addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['p1'], ['p1'])));
    await assertSucceeds(addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['*'], ['p1'])));
    await assertFails(addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['p1', 'p2'], ['p1'])));
    await assertFails(addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['p1'], ['p2'])));
    await assertFails(addDoc(col(fs(env, 's1')), entry('s1', 'note', ['s1'], ['s1'])));
    await assertFails(addDoc(col(fs(env, 'stranger')), entry('stranger', 'note', ['*'], ['stranger'])));
  });

  it('lecture selon les lecteurs', async () => {
    await assertFails(getDoc(doc(col(fs(env, 'p1')), 'secret')));
    await assertSucceeds(getDoc(doc(col(fs(env, 'gm')), 'secret')));
    const mine = await addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['p1'], ['p1']));
    await assertFails(getDoc(doc(col(fs(env, 'p2')), mine.id)));
    await assertSucceeds(
      getDocs(query(col(fs(env, 'p2')), where('readers', 'array-contains-any', ['*', 'p2']))),
    );
    await assertFails(getDocs(col(fs(env, 'p2'))));
  });

  it('edition : MJ partout, joueur sur ses notes sans changer la propriete', async () => {
    const note = await addDoc(col(fs(env, 'p1')), entry('p1', 'note', ['p1'], ['p1']));
    const r = (uid: string) => doc(col(fs(env, uid)), note.id);
    await assertSucceeds(
      updateDoc(r('p1'), { content: 'Moi', readers: ['*'], updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(r('p1'), { ownerIds: ['p1', 'p2'], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(r('p1'), { kind: 'page', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(r('p2'), { content: 'x', updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(col(fs(env, 'gm')), 'secret'), { readers: ['p2'], updatedAt: serverTimestamp() }),
    );
    await assertFails(deleteDoc(r('p2')));
    await assertSucceeds(deleteDoc(r('p1')));
  });

  it('source secrete : MJ seulement', async () => {
    const p = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'journal', 'secret', 'private', 'gm');
    await assertSucceeds(setDoc(p('gm'), { source: ':::secret[a] X\ny\n:::', revealed: [] }));
    await assertFails(getDoc(p('p1')));
    await assertFails(setDoc(p('p1'), { source: '', revealed: [] }));
    await assertFails(setDoc(p('gm'), { source: '', revealed: [], extra: 1 }));
  });
});

describe('montrer aux joueurs', () => {
  beforeEach(seed);
  const stateDoc = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'state', 'live');
  const showcase = { title: 'Carte', imageUrl: null, text: 'Bienvenue', journalId: 'secret', nonce: 1 };
  it('le MJ pousse un affichage, les joueurs le lisent', async () => {
    await assertSucceeds(setDoc(stateDoc('gm'), { showcase }, { merge: true }));
    await assertSucceeds(getDoc(stateDoc('p1')));
    await assertFails(setDoc(stateDoc('p1'), { showcase }, { merge: true }));
    await assertFails(setDoc(stateDoc('gm'), { showcase: { ...showcase, html: '<b>' } }, { merge: true }));
  });
});
