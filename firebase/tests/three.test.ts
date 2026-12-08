import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, type Firestore, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
const SID = 'crypte';

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

const grid = {
  type: 'square',
  size: 70,
  offsetX: 0,
  offsetY: 0,
  color: '#ebe2cd',
  opacity: 0.2,
  unit: 'm',
  unitPerCell: 1.5,
};
const scene = () => ({
  name: 'Crypte',
  background: null,
  width: 1400,
  height: 1400,
  bgColor: '#0f1614',
  grid,
  playersCanDraw: false,
  sortKey: 1,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const decor = {
  assetId: 'a1',
  url: 'https://firebasestorage.googleapis.com/v0/b/x/o/crypte.glb',
  ext: 'glb',
  width: 20,
  rotation: 90,
  x: 700,
  y: 700,
  showMap: false,
};
const model = { assetId: 'm1', url: 'https://x/gobelin.glb', ext: 'glb', scale: 1.2 };

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1'], status: 'live' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'gm'), { role: 'gm' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'p1'), { role: 'player' });
    await setDoc(doc(db, 'campaigns', CID, 'state', 'live'), { activeSceneId: SID, forcedView: null });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID), { ...scene(), createdAt: Timestamp.now() });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID, 'tokens', 'hero'), {
      name: 'Héros',
      imageUrl: null,
      assetId: null,
      x: 105,
      y: 105,
      size: 1,
      rotation: 0,
      layer: 'token',
      hidden: false,
      locked: false,
      ownerIds: ['p1'],
      color: '#dc4f2f',
      showName: true,
      bar: null,
      conditions: [],
      model,
      elevation: 0,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });
});

describe('3D', () => {
  it('decor de scene : MJ seulement, champs valides', async () => {
    const ref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'scenes', SID);
    await assertSucceeds(updateDoc(ref('gm'), { decor, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref('p1'), { decor, updatedAt: serverTimestamp() }));
    await assertFails(
      updateDoc(ref('gm'), { decor: { ...decor, ext: 'exe' }, updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(ref('gm'), { decor: { ...decor, width: 0 }, updatedAt: serverTimestamp() }));
    await assertFails(
      updateDoc(ref('gm'), { decor: { ...decor, url: 'javascript:alert(1)' }, updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(updateDoc(ref('gm'), { decor: null, updatedAt: serverTimestamp() }));
  });

  it('figurine : MJ change le modele, le joueur bouge et monte son jeton', async () => {
    const ref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'scenes', SID, 'tokens', 'hero');
    await assertSucceeds(
      updateDoc(ref('gm'), { model: { ...model, scale: 2 }, updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(ref('gm'), { model: { ...model, scale: 50 }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref('gm'), { elevation: 500, updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(ref('p1'), { x: 175, y: 105, elevation: 2, updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(ref('p1'), { model: null, updatedAt: serverTimestamp() }));
  });
});
