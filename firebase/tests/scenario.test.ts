import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  type Firestore,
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

const node = (extra: Record<string, unknown> = {}) => ({
  title: 'La taverne du Pendu',
  kind: 'scene',
  x: 10,
  y: -40.5,
  links: [{ to: 'n2', label: 'si les PJ fuient' }],
  status: 'todo',
  sceneId: null,
  journalIds: ['j1'],
  actorIds: [],
  notes: 'Le tavernier ment.',
  updatedAt: serverTimestamp(),
  ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1'], status: 'live' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'gm'), { role: 'gm' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'p1'), { role: 'player' });
  });
});

describe('scenario', () => {
  it('reserve au MJ, noeuds valides', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'scenario');
    await assertSucceeds(setDoc(doc(col('gm'), 'n1'), node()));
    await assertSucceeds(updateDoc(doc(col('gm'), 'n1'), { status: 'active', updatedAt: serverTimestamp() }));
    await assertSucceeds(getDocs(col('gm')));
    await assertFails(getDocs(col('p1')));
    await assertFails(setDoc(doc(col('p1'), 'n2'), node()));
    await assertFails(setDoc(doc(col('gm'), 'n2'), node({ kind: 'boss' })));
    await assertFails(setDoc(doc(col('gm'), 'n2'), node({ title: '' })));
    await assertFails(setDoc(doc(col('gm'), 'n2'), node({ secret: true })));
  });
});
