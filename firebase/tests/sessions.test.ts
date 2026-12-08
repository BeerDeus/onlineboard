import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  deleteField,
  doc,
  type Firestore,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1', 'p2'], status: 'prep' });
    for (const [uid, role] of [
      ['gm', 'gm'],
      ['p1', 'player'],
      ['p2', 'player'],
    ]) {
      await setDoc(doc(db, 'campaigns', CID, 'members', uid as string), { role });
    }
  });
});

const session = (over: Record<string, unknown> = {}) => ({
  title: 'Session 3',
  scheduledAt: Timestamp.fromMillis(Date.now() + 86400000),
  durationMin: 180,
  status: 'planned',
  availability: {},
  startedAt: null,
  endedAt: null,
  summary: '',
  xp: [],
  xpApplied: false,
  createdBy: 'gm',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...over,
});
const ref = (uid: string | null, sid = 's1') => doc(fs(env, uid), 'campaigns', CID, 'sessions', sid);

describe('sessions', () => {
  it('le MJ planifie ; les membres lisent, pas les étrangers', async () => {
    await assertSucceeds(setDoc(ref('gm'), session()));
    await assertSucceeds(getDoc(ref('p1')));
    await assertFails(getDoc(ref('stranger')));
    await assertFails(setDoc(ref('p1', 's2'), session({ createdBy: 'p1' })));
    await assertFails(setDoc(ref('gm', 's3'), session({ status: 'live' })));
    await assertFails(setDoc(ref('gm', 's4'), session({ durationMin: 5000 })));
  });

  it('chaque joueur ne renseigne que sa disponibilité, avant la session', async () => {
    await assertSucceeds(setDoc(ref('gm'), session()));
    await assertSucceeds(updateDoc(ref('p1'), { 'availability.p1': 'yes', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref('p1'), { 'availability.p1': 'maybe', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref('p1'), { 'availability.p2': 'no', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref('p1'), { 'availability.p1': 'peut-etre', updatedAt: serverTimestamp() }));
    await assertFails(
      updateDoc(ref('p1'), { 'availability.p1': 'no', title: 'Autre', updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(
      updateDoc(ref('p1'), { 'availability.p1': deleteField(), updatedAt: serverTimestamp() }),
    );
    // Session terminee : plus de changement de disponibilite
    await assertSucceeds(updateDoc(ref('gm'), { status: 'done', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref('p2'), { 'availability.p2': 'yes', updatedAt: serverTimestamp() }));
  });

  it('résumé et XP : MJ seulement', async () => {
    await assertSucceeds(setDoc(ref('gm'), session()));
    const end = {
      status: 'done',
      summary: '## Session 3\n\nLa crypte est tombée.',
      xp: [{ actorId: 'a1', name: 'Ayla', amount: 300 }],
      xpApplied: true,
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await assertFails(updateDoc(ref('p1'), end));
    await assertSucceeds(updateDoc(ref('gm'), end));
    await assertFails(deleteDoc(ref('p1')));
    await assertSucceeds(deleteDoc(ref('gm')));
  });
});
