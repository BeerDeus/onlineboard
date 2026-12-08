import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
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

const playlist = (extra: Record<string, unknown> = {}) => ({
  name: 'Taverne',
  mode: 'loop',
  tracks: [{ id: 't1', assetId: 'a1', name: 'Luth', url: 'https://x/luth.ogg', volume: 1, duration: 90 }],
  volume: 0.7,
  sortKey: 1,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...extra,
});

const channel = (extra: Record<string, unknown> = {}) => ({
  kind: 'music',
  playlistId: 'pl1',
  trackId: 't1',
  name: 'Luth',
  url: 'https://x/luth.ogg',
  loop: true,
  volume: 0.7,
  playing: true,
  startedAt: serverTimestamp(),
  offset: 0,
  duration: 90,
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

describe('playlists', () => {
  it('reservees au MJ, valides', async () => {
    const col = (uid: string) => collection(fs(env, uid), 'campaigns', CID, 'playlists');
    await assertSucceeds(setDoc(doc(col('gm'), 'pl1'), playlist()));
    await assertSucceeds(updateDoc(doc(col('gm'), 'pl1'), { volume: 0.3, updatedAt: serverTimestamp() }));
    await assertFails(getDocs(col('p1')));
    await assertFails(setDoc(doc(col('p1'), 'pl2'), playlist()));
    await assertFails(setDoc(doc(col('gm'), 'pl2'), playlist({ mode: 'radio' })));
    await assertFails(setDoc(doc(col('gm'), 'pl2'), playlist({ volume: 2 })));
    await assertFails(setDoc(doc(col('gm'), 'pl2'), playlist({ name: '' })));
    await assertFails(
      updateDoc(doc(col('gm'), 'pl1'), { createdAt: new Date(0), updatedAt: serverTimestamp() }),
    );
  });
});

describe('sound', () => {
  it('le MJ joue, toute la table ecoute', async () => {
    const ref = (uid: string, id = 'pl1') => doc(fs(env, uid), 'campaigns', CID, 'sound', id);
    await assertSucceeds(setDoc(ref('gm'), channel()));
    await assertSucceeds(getDoc(ref('p1')));
    await assertFails(getDoc(ref('stranger')));
    await assertSucceeds(
      updateDoc(ref('gm'), { playing: false, offset: 12.5, updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(ref('p1'), { playing: false, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref('p1')));
    await assertSucceeds(setDoc(ref('gm', 'fx1'), channel({ kind: 'sfx', playlistId: null, loop: false })));
    await assertSucceeds(deleteDoc(ref('gm', 'fx1')));
  });
  it('rejette les canaux invalides', async () => {
    const ref = doc(fs(env, 'gm'), 'campaigns', CID, 'sound', 'x');
    await assertFails(setDoc(ref, channel({ url: 'javascript:alert(1)' })));
    await assertFails(setDoc(ref, channel({ volume: -1 })));
    await assertFails(setDoc(ref, channel({ offset: -3 })));
    await assertFails(setDoc(ref, channel({ kind: 'voice' })));
    await assertFails(setDoc(ref, channel({ extra: 1 })));
  });
});
