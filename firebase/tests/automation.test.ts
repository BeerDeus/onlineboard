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

const trigger = (extra: Record<string, unknown> = {}) => ({
  name: 'Dalle piégée',
  enabled: true,
  event: { type: 'enter', regionId: 'r1', sceneId: 's1', wallId: null },
  condition: { who: 'pc', name: '', once: true, chance: 100 },
  actions: [{ type: 'damage', formula: '2d6', label: 'Fléchettes' }],
  fired: 0,
  sortKey: 1,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...extra,
});

const region = (extra: Record<string, unknown> = {}) => ({
  name: 'Dalle',
  points: [0, 0, 70, 0, 70, 70, 0, 70],
  color: '#dc4f2f',
  createdAt: serverTimestamp(),
  ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1'], status: 'live' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'gm'), { role: 'gm' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'p1'), { role: 'player' });
    await setDoc(doc(db, 'campaigns', CID, 'state', 'live'), { activeSceneId: 's1', forcedView: null });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', 's1'), { name: 'Crypte' });
  });
});

describe('triggers', () => {
  it('reserves au MJ et valides', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'triggers');
    await assertSucceeds(setDoc(doc(col('gm'), 't1'), trigger()));
    await assertSucceeds(
      updateDoc(doc(col('gm'), 't1'), { enabled: false, fired: 1, updatedAt: serverTimestamp() }),
    );
    await assertFails(getDocs(col('p1')));
    await assertFails(setDoc(doc(col('p1'), 't2'), trigger()));
    await assertFails(
      setDoc(
        doc(col('gm'), 't2'),
        trigger({ event: { type: 'boom', regionId: null, sceneId: null, wallId: null } }),
      ),
    );
    await assertFails(
      setDoc(doc(col('gm'), 't2'), trigger({ condition: { who: 'pc', name: '', once: true, chance: 140 } })),
    );
    await assertFails(setDoc(doc(col('gm'), 't2'), trigger({ actions: Array(13).fill({ type: 'chat' }) })));
    await assertFails(setDoc(doc(col('gm'), 't2'), trigger({ fired: -1 })));
  });
});

describe('regions', () => {
  it('invisibles des joueurs, meme sur la scene active', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'scenes', 's1', 'regions');
    await assertSucceeds(setDoc(doc(col('gm'), 'r1'), region()));
    await assertSucceeds(getDocs(col('gm')));
    await assertFails(getDocs(col('p1')));
    await assertFails(setDoc(doc(col('p1'), 'r2'), region()));
    await assertFails(setDoc(doc(col('gm'), 'r2'), region({ points: [0, 0, 1, 1] })));
    await assertFails(setDoc(doc(col('gm'), 'r2'), region({ color: 'red' })));
  });
});

describe('scripts', () => {
  it('reserves au MJ, taille bornee', async () => {
    const ref = (uid: string, id = 'sc1') => doc(fs(env, uid), 'campaigns', CID, 'scripts', id);
    const sc = {
      name: 'Pièges',
      code: 'ob.chat("Clic !")',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(ref('gm'), sc));
    await assertFails(getDocs(collection(fs(env, 'p1'), 'campaigns', CID, 'scripts')));
    await assertFails(setDoc(ref('p1', 'sc2'), sc));
    await assertFails(setDoc(ref('gm', 'sc2'), { ...sc, code: 'x'.repeat(20001) }));
  });
});
