import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
const SID = 'scene1';

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

async function seed(status: 'prep' | 'live' = 'live', active: string | null = SID, playersCanDraw = false) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'campaigns', CID), {
      ownerId: 'gm',
      memberIds: ['gm', 'p1', 'p2'],
      status,
      maxPlayers: 5,
      playerCount: 2,
    });
    for (const [uid, role] of [
      ['gm', 'gm'],
      ['p1', 'player'],
      ['p2', 'player'],
    ]) {
      await setDoc(doc(db, 'campaigns', CID, 'members', uid), { role });
    }
    await setDoc(doc(db, 'campaigns', CID, 'state', 'live'), { activeSceneId: active, forcedView: null });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID), {
      ...scene(),
      playersCanDraw,
      createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', 'secret'), { ...scene(), createdAt: Timestamp.now() });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID, 'tokens', 'hero'), {
      ...token(),
      ownerIds: ['p1'],
      createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'campaigns', CID, 'scenes', SID, 'tokens', 'ambush'), {
      ...token(),
      hidden: true,
      createdAt: Timestamp.now(),
    });
  });
}

const scene = () => ({
  name: 'Taverne',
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
});

const token = () => ({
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
  ownerIds: [] as string[],
  color: '#dc4f2f',
  showName: true,
  bar: { value: 10, max: 12, public: false },
  conditions: [] as string[],
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

const tokens = (db: Firestore, sid = SID) => collection(db, 'campaigns', CID, 'scenes', sid, 'tokens');

describe('scenes', () => {
  beforeEach(() => seed());

  it('le MJ cree et liste les scenes ; un joueur non', async () => {
    await assertSucceeds(setDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', 'new'), scene()));
    await assertFails(setDoc(doc(fs(env, 'p1'), 'campaigns', CID, 'scenes', 'new2'), scene()));
    await assertSucceeds(getDocs(collection(fs(env, 'gm'), 'campaigns', CID, 'scenes')));
    await assertFails(getDocs(collection(fs(env, 'p1'), 'campaigns', CID, 'scenes')));
  });

  it('un joueur ne lit que la scene active, et seulement partie lancee', async () => {
    await assertSucceeds(getDoc(doc(fs(env, 'p1'), 'campaigns', CID, 'scenes', SID)));
    await assertFails(getDoc(doc(fs(env, 'p1'), 'campaigns', CID, 'scenes', 'secret')));
    await seed('prep');
    await assertFails(getDoc(doc(fs(env, 'p1'), 'campaigns', CID, 'scenes', SID)));
    await assertSucceeds(getDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', SID)));
  });

  it('refuse une grille invalide', async () => {
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'scenes', 'bad'), {
        ...scene(),
        grid: { ...scene().grid, size: 2 },
      }),
    );
  });

  it('etat de table : MJ ecrit, membres lisent', async () => {
    const ref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'state', 'live');
    await assertSucceeds(
      setDoc(ref('gm'), { activeSceneId: SID, forcedView: { sceneId: SID, x: 1, y: 2, scale: 1, nonce: 3 } }),
    );
    await assertFails(setDoc(ref('p1'), { activeSceneId: 'secret', forcedView: null }));
    await assertSucceeds(getDoc(ref('p1')));
    await assertFails(getDoc(ref('stranger')));
  });
});

describe('jetons', () => {
  beforeEach(() => seed());

  it('les joueurs ne voient pas les jetons caches', async () => {
    await assertSucceeds(getDocs(query(tokens(fs(env, 'p1')), where('hidden', '==', false))));
    await assertFails(getDocs(tokens(fs(env, 'p1'))));
    await assertFails(getDoc(doc(tokens(fs(env, 'p1')), 'ambush')));
    await assertSucceeds(getDocs(tokens(fs(env, 'gm'))));
  });

  it('le proprietaire deplace son jeton, pas celui des autres', async () => {
    await assertSucceeds(
      updateDoc(doc(tokens(fs(env, 'p1')), 'hero'), { x: 175, y: 105, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(tokens(fs(env, 'p2')), 'hero'), { x: 175, updatedAt: serverTimestamp() }),
    );
  });

  it('le proprietaire ne peut pas changer les attributs reserves au MJ', async () => {
    await assertFails(
      updateDoc(doc(tokens(fs(env, 'p1')), 'hero'), { size: 4, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(tokens(fs(env, 'p1')), 'hero'), {
        bar: { value: 99, max: 99, public: false },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(tokens(fs(env, 'p1')), 'hero'), {
        bar: { value: 4, max: 12, public: false },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('jeton verrouille : seul le MJ le deplace', async () => {
    await updateDoc(doc(tokens(fs(env, 'gm')), 'hero'), { locked: true, updatedAt: serverTimestamp() });
    await assertFails(updateDoc(doc(tokens(fs(env, 'p1')), 'hero'), { x: 0, updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(tokens(fs(env, 'gm')), 'hero'), { x: 0, updatedAt: serverTimestamp() }),
    );
  });

  it('seul le MJ cree / supprime', async () => {
    await assertFails(addDoc(tokens(fs(env, 'p1')), token()));
    await assertSucceeds(addDoc(tokens(fs(env, 'gm')), token()));
    await assertFails(deleteDoc(doc(tokens(fs(env, 'p1')), 'hero')));
    await assertSucceeds(deleteDoc(doc(tokens(fs(env, 'gm')), 'hero')));
  });
});

describe('dessins', () => {
  const drawing = (uid: string) => ({
    kind: 'free',
    points: [0, 0, 10, 10, 20, 5],
    color: '#dc4f2f',
    width: 3,
    authorId: uid,
    createdAt: serverTimestamp(),
  });
  const drawings = (db: Firestore) => collection(db, 'campaigns', CID, 'scenes', SID, 'drawings');

  it('joueurs : seulement si la scene l’autorise', async () => {
    await seed('live', SID, false);
    await assertFails(addDoc(drawings(fs(env, 'p1')), drawing('p1')));
    await assertSucceeds(addDoc(drawings(fs(env, 'gm')), drawing('gm')));
    await seed('live', SID, true);
    const ref = await assertSucceeds(addDoc(drawings(fs(env, 'p1')), drawing('p1')));
    await assertFails(addDoc(drawings(fs(env, 'p1')), drawing('p2')));
    await assertFails(deleteDoc(doc(drawings(fs(env, 'p2')), ref.id)));
    await assertSucceeds(deleteDoc(doc(drawings(fs(env, 'p1')), ref.id)));
  });
});

describe('chat', () => {
  beforeEach(() => seed());
  const msg = (uid: string, visibleTo: string[], extra: Record<string, unknown> = {}) => ({
    authorId: uid,
    authorName: uid,
    color: '#dc4f2f',
    kind: 'text',
    text: 'Bonjour',
    roll: null,
    visibleTo,
    whisperNames: [],
    createdAt: serverTimestamp(),
    ...extra,
  });
  const chat = (db: Firestore) => collection(db, 'campaigns', CID, 'chat');

  it('message public et chuchotement', async () => {
    await assertSucceeds(addDoc(chat(fs(env, 'p1')), msg('p1', ['*'])));
    await assertSucceeds(addDoc(chat(fs(env, 'p1')), msg('p1', ['p1', 'gm'])));
    await assertFails(addDoc(chat(fs(env, 'p1')), msg('p2', ['*'])));
    await assertFails(addDoc(chat(fs(env, 'p1')), msg('p1', ['p2'])));
    await assertFails(addDoc(chat(fs(env, 'stranger')), msg('stranger', ['*'])));
    await assertFails(addDoc(chat(fs(env, 'p1')), msg('p1', ['*'], { kind: 'system' })));
  });

  it('un joueur ne lit que ce qui lui est destine', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(chat(db), 'pub'), { ...msg('gm', ['*']), createdAt: Timestamp.now() });
      await setDoc(doc(chat(db), 'secret'), { ...msg('gm', ['gm', 'p2']), createdAt: Timestamp.now() });
    });
    const q = (uid: string) =>
      query(
        chat(fs(env, uid)),
        where('visibleTo', 'array-contains-any', ['*', uid]),
        orderBy('createdAt', 'desc'),
        limit(50),
      );
    await assertSucceeds(getDocs(q('p1')));
    await assertFails(getDocs(query(chat(fs(env, 'p1')), orderBy('createdAt', 'desc'))));
    await assertFails(getDoc(doc(chat(fs(env, 'p1')), 'secret')));
    await assertSucceeds(getDoc(doc(chat(fs(env, 'p2')), 'secret')));
    await assertSucceeds(getDocs(query(chat(fs(env, 'gm')), orderBy('createdAt', 'desc'))));
  });
});

describe('secret temps reel', () => {
  beforeEach(() => seed());
  const ref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'secrets', 'rtdb');
  it('cree par le proprietaire, lu par les membres', async () => {
    await assertFails(setDoc(ref('p1'), { key: 'x'.repeat(40) }));
    await assertFails(setDoc(ref('gm'), { key: 'court' }));
    await assertSucceeds(setDoc(ref('gm'), { key: 'k'.repeat(40) }));
    await assertSucceeds(getDoc(ref('p1')));
    await assertFails(getDoc(ref('stranger')));
  });
});
