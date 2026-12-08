import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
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
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1', 'p2'], status: 'live' });
    for (const [uid, role] of [
      ['gm', 'gm'],
      ['p1', 'player'],
      ['p2', 'player'],
    ]) {
      await setDoc(doc(db, 'campaigns', CID, 'members', uid), { role });
    }
    await setDoc(doc(db, 'campaigns', CID, 'actors', 'ayla'), {
      name: 'Ayla',
      kind: 'pc',
      portraitUrl: null,
      ownerIds: ['p1'],
      readers: ['*'],
      data: {},
      createdBy: 'p1',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

const item = () => ({
  name: 'Épée longue',
  category: 'Arme',
  description: 'Tranchante.',
  imageUrl: null,
  weight: 1.5,
  value: '15 po',
  roll: '1d8+@for.mod',
  tags: ['martiale'],
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const items = (db: Firestore) => collection(db, 'campaigns', CID, 'items');
const bag = [{ id: 'a', itemId: null, name: 'Corde', qty: 1 }];

describe('catalogue d’objets', () => {
  beforeEach(seed);
  it('reserve au MJ', async () => {
    const r = await assertSucceeds(addDoc(items(fs(env, 'gm')), item()));
    await assertFails(addDoc(items(fs(env, 'p1')), item()));
    await assertFails(getDoc(doc(items(fs(env, 'p1')), r.id)));
    await assertFails(getDocs(items(fs(env, 'p1'))));
    await assertSucceeds(
      updateDoc(doc(items(fs(env, 'gm')), r.id), { weight: 2, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(items(fs(env, 'gm')), r.id), { weight: -1, updatedAt: serverTimestamp() }),
    );
    await assertFails(addDoc(items(fs(env, 'gm')), { ...item(), price: 3 }));
  });
});

describe('inventaire et etiquettes des fiches', () => {
  beforeEach(seed);
  const ayla = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'actors', 'ayla');
  it('le proprietaire range son sac, pas les etiquettes', async () => {
    await assertSucceeds(updateDoc(ayla('p1'), { inventory: bag, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ayla('p2'), { inventory: [], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ayla('p1'), { tags: ['boss'], updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(ayla('gm'), { tags: ['héros'], inventory: [], updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(ayla('gm'), {
        inventory: Array.from({ length: 201 }, (_, i) => ({ id: String(i) })),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
