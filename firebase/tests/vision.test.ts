import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  type Firestore,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
const SID = 'scene1';

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

const wall = (extra: Record<string, unknown> = {}) => ({
  x1: 0,
  y1: 0,
  x2: 140,
  y2: 0,
  kind: 'wall',
  open: false,
  locked: false,
  ...extra,
});
const light = () => ({ x: 100, y: 100, bright: 4, dim: 8, color: '#ffb347', intensity: 0.8, on: true });

async function seed(active: string | null = SID) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), { ownerId: 'gm', memberIds: ['gm', 'p1'], status: 'live' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'gm'), { role: 'gm' });
    await setDoc(doc(db, 'campaigns', CID, 'members', 'p1'), { role: 'player' });
    await setDoc(doc(db, 'campaigns', CID, 'state', 'live'), { activeSceneId: active, forcedView: null });
    const w = (id: string, d: Record<string, unknown>) =>
      setDoc(doc(db, 'campaigns', CID, 'scenes', SID, 'walls', id), d);
    await w('w', wall());
    await w('door', wall({ kind: 'door' }));
    await w('locked', wall({ kind: 'door', locked: true }));
    await w('secret', wall({ kind: 'secret' }));
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID, 'lights', 'l'), light());
  });
}

const walls = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'scenes', SID, 'walls');
const lights = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'scenes', SID, 'lights');

describe('murs et lumieres', () => {
  beforeEach(() => seed());

  it('le MJ pose des murs valides ; le joueur non', async () => {
    await assertSucceeds(setDoc(doc(walls('gm'), 'n'), wall({ kind: 'window' })));
    await assertFails(setDoc(doc(walls('gm'), 'bad'), wall({ kind: 'mur' })));
    await assertFails(setDoc(doc(walls('gm'), 'bad2'), { ...wall(), extra: 1 }));
    await assertFails(setDoc(doc(walls('p1'), 'n2'), wall()));
  });

  it('le joueur lit les murs de la scene montree, pas des autres', async () => {
    await assertSucceeds(getDocs(walls('p1')));
    await assertSucceeds(getDocs(lights('p1')));
    await seed('other');
    await assertFails(getDocs(walls('p1')));
    await assertFails(getDocs(lights('p1')));
  });

  it('le joueur ouvre une porte non verrouillee, rien d autre', async () => {
    await assertSucceeds(updateDoc(doc(walls('p1'), 'door'), { open: true }));
    await assertFails(updateDoc(doc(walls('p1'), 'locked'), { open: true }));
    await assertFails(updateDoc(doc(walls('p1'), 'secret'), { open: true }));
    await assertFails(updateDoc(doc(walls('p1'), 'w'), { open: true }));
    await assertFails(updateDoc(doc(walls('p1'), 'door'), { open: true, locked: false, x1: 5 }));
    await assertSucceeds(updateDoc(doc(walls('gm'), 'locked'), { open: true, locked: false }));
  });

  it('lumieres : MJ seulement, valeurs bornees', async () => {
    await assertSucceeds(setDoc(doc(lights('gm'), 'n'), light()));
    await assertFails(setDoc(doc(lights('gm'), 'bad'), { ...light(), intensity: 2 }));
    await assertFails(setDoc(doc(lights('p1'), 'n2'), light()));
  });

  it('vision de scene et des jetons', async () => {
    const base = {
      name: 'Crypte',
      background: null,
      width: 2000,
      height: 1400,
      bgColor: '#0f1614',
      grid: {
        type: 'square',
        size: 70,
        offsetX: 0,
        offsetY: 0,
        color: '#ebe2cd',
        opacity: 0.2,
        unit: 'm',
        unitPerCell: 1.5,
      },
      playersCanDraw: false,
      sortKey: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const sref = doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', 'crypt');
    await assertSucceeds(
      setDoc(sref, { ...base, vision: { fog: true, darkness: 0.7, explore: true, resetAt: 0 } }),
    );
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', 'c2'), {
        ...base,
        vision: { fog: true, darkness: 3, explore: true, resetAt: 0 },
      }),
    );
    const token = {
      name: 'Ayla',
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
      sight: { enabled: true, range: null, darkvision: 12 },
      light: { bright: 4, dim: 8, color: '#ffb347' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const tref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'scenes', SID, 'tokens', 't');
    await assertSucceeds(setDoc(tref('gm'), token));
    // Le joueur ne s'accorde pas la vision dans le noir
    await assertFails(
      updateDoc(tref('p1'), {
        sight: { enabled: true, range: null, darkvision: 60 },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(updateDoc(tref('p1'), { x: 175, updatedAt: serverTimestamp() }));
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', SID, 'tokens', 'bad'), {
        ...token,
        sight: { enabled: true, range: 0, darkvision: 0 },
        createdAt: Timestamp.now(),
      }),
    );
  });
});
