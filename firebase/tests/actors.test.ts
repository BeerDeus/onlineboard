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
import { ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

const system = (enabled = true) => ({
  version: 1,
  fields: [],
  layout: { tabs: [] },
  creation: { enabled, steps: [], abilities: null },
  rolls: [],
  tokenBar: null,
  updatedAt: serverTimestamp(),
});

async function seed(creationEnabled = true) {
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
    await setDoc(doc(db, 'campaigns', CID, 'system', 'main'), {
      ...system(creationEnabled),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'campaigns', CID, 'actors', 'npc1'), {
      ...actor('gm', 'npc', [], []),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

const actor = (uid: string, kind = 'pc', ownerIds = [uid], readers = ['*']) => ({
  name: 'Ayla',
  kind,
  portraitUrl: null,
  ownerIds,
  readers,
  data: { for: 15 },
  createdBy: uid,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const actors = (db: Firestore) => collection(db, 'campaigns', CID, 'actors');

describe('systeme de regles', () => {
  beforeEach(() => seed());
  it('le MJ ecrit, les membres lisent', async () => {
    const r = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'system', 'main');
    await assertSucceeds(setDoc(r('gm'), system()));
    await assertFails(setDoc(r('p1'), system()));
    await assertSucceeds(getDoc(r('p1')));
    await assertFails(getDoc(r('stranger')));
  });
});

describe('fiches', () => {
  beforeEach(() => seed());

  it('un joueur cree son personnage si la creation est ouverte', async () => {
    await assertSucceeds(addDoc(actors(fs(env, 'p1')), actor('p1')));
    await assertFails(addDoc(actors(fs(env, 'p1')), actor('p1', 'npc')));
    await assertFails(addDoc(actors(fs(env, 'p1')), actor('p1', 'pc', ['p2'])));
    await assertFails(addDoc(actors(fs(env, 's1')), actor('s1')));
    await seed(false);
    await assertFails(addDoc(actors(fs(env, 'p1')), actor('p1')));
    await assertSucceeds(addDoc(actors(fs(env, 'gm')), actor('gm', 'npc', [], [])));
  });

  it('lecture : fiches partagees et siennes ; PNJ secrets reserves au MJ', async () => {
    const mine = await addDoc(actors(fs(env, 'p1')), actor('p1', 'pc', ['p1'], ['p1']));
    await assertSucceeds(getDoc(doc(actors(fs(env, 'p1')), mine.id)));
    await assertFails(getDoc(doc(actors(fs(env, 'p2')), mine.id)));
    await assertFails(getDoc(doc(actors(fs(env, 'p1')), 'npc1')));
    await assertSucceeds(getDoc(doc(actors(fs(env, 'gm')), 'npc1')));
    await assertSucceeds(
      getDocs(query(actors(fs(env, 'p2')), where('readers', 'array-contains-any', ['*', 'p2']))),
    );
    await assertFails(getDocs(actors(fs(env, 'p2'))));
  });

  it('le proprietaire edite les donnees, pas la propriete ni la visibilite', async () => {
    const mine = await addDoc(actors(fs(env, 'p1')), actor('p1'));
    const r = (uid: string) => doc(actors(fs(env, uid)), mine.id);
    await assertSucceeds(updateDoc(r('p1'), { data: { for: 16 }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(r('p1'), { ownerIds: ['p1', 'p2'], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(r('p1'), { kind: 'npc', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(r('p2'), { data: { for: 3 }, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(r('gm'), { readers: ['p1'], updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(r('p2')));
    await assertSucceeds(deleteDoc(r('p1')));
  });

  it('notes secretes : MJ seulement', async () => {
    const p = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'actors', 'npc1', 'private', 'gm');
    await assertSucceeds(setDoc(p('gm'), { notes: 'Traître !' }));
    await assertFails(getDoc(p('p1')));
    await assertFails(setDoc(p('p1'), { notes: 'x' }));
    await assertFails(setDoc(p('gm'), { notes: 'x', extra: 1 }));
    // Lecture en liste (export de campagne)
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'actors', 'npc1', 'private');
    await assertSucceeds(getDocs(col('gm')));
    await assertFails(getDocs(col('p1')));
    await assertSucceeds(deleteDoc(p('gm')));
  });
});

describe('portraits', () => {
  beforeEach(async () => {
    await seed();
    await env.clearStorage();
  });
  const st = (uid: string) => env.authenticatedContext(uid).storage();
  it('chacun depose ses portraits', async () => {
    await assertSucceeds(
      uploadBytes(ref(st('p1') as never, `campaigns/${CID}/portraits/p1/a.webp`), new Uint8Array(10), {
        contentType: 'image/webp',
      }),
    );
    await assertFails(
      uploadBytes(ref(st('p1') as never, `campaigns/${CID}/portraits/p2/a.webp`), new Uint8Array(10), {
        contentType: 'image/webp',
      }),
    );
    await assertFails(
      uploadBytes(
        ref(st('stranger') as never, `campaigns/${CID}/portraits/stranger/a.webp`),
        new Uint8Array(10),
        {
          contentType: 'image/webp',
        },
      ),
    );
  });
});
