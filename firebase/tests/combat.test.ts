import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, type Firestore, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());

const fighter = (name: string, ownerIds: string[], initiative: number | null = null, hidden = false) => ({
  name: hidden ? '' : name,
  tokenId: null,
  actorId: null,
  imageUrl: null,
  initiative,
  hidden,
  ownerIds,
  effects: [] as Array<{ id: string; name: string; rounds: number | null }>,
  defeated: false,
});

const combat = () => ({
  active: true,
  sceneId: null,
  round: 1,
  turn: 0,
  order: ['a', 'g', 'b'],
  combatants: {
    a: { ...fighter('Ayla', ['p1'], 15), effects: [{ id: 'e', name: 'Béni', rounds: 2 }] },
    g: fighter('', [], 12, true),
    b: fighter('Bran', ['p2'], null),
  },
  lastActor: null,
  updatedAt: serverTimestamp(),
});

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
    await setDoc(doc(db, 'campaigns', CID, 'combat', 'current'), { ...combat(), updatedAt: new Date() });
  });
}
const ref = (uid: string) => doc(fs(env, uid), 'campaigns', CID, 'combat', 'current');

describe('combat', () => {
  beforeEach(seed);

  it('lecture par les membres, ecriture libre du MJ', async () => {
    await assertSucceeds(getDoc(ref('s1')));
    await assertFails(getDoc(ref('stranger')));
    await assertSucceeds(setDoc(ref('gm'), combat()));
    await assertFails(setDoc(ref('p1'), combat()));
    await assertFails(setDoc(doc(fs(env, 'gm'), 'campaigns', CID, 'combat', 'other'), combat()));
  });

  it('le MJ reordonne en preparation et un joueur echoue sans planter (index hors bornes)', async () => {
    await assertSucceeds(
      setDoc(ref('gm'), { ...combat(), active: false, round: 0, turn: 1, order: ['g', 'a', 'b'] }),
    );
    await assertSucceeds(setDoc(ref('gm'), { ...combat(), order: [], combatants: {}, turn: 0 }));
    await assertFails(
      updateDoc(ref('p1'), { turn: 1, round: 1, lastActor: 'a', updatedAt: serverTimestamp() }),
    );
  });

  it('un joueur fixe l’initiative de son combattant seulement', async () => {
    await assertSucceeds(
      updateDoc(ref('p2'), {
        'combatants.b.initiative': 9,
        order: ['a', 'g', 'b'],
        lastActor: 'b',
        updatedAt: serverTimestamp(),
      }),
    );
    // Pas celle d'un autre
    await assertFails(
      updateDoc(ref('p2'), { 'combatants.a.initiative': 1, lastActor: 'a', updatedAt: serverTimestamp() }),
    );
    // Annoncer son id mais toucher un autre combattant
    await assertFails(
      updateDoc(ref('p2'), {
        'combatants.b.initiative': 3,
        'combatants.a.initiative': 1,
        lastActor: 'b',
        updatedAt: serverTimestamp(),
      }),
    );
    // Ni autre chose que l'initiative
    await assertFails(
      updateDoc(ref('p2'), { 'combatants.b.defeated': true, lastActor: 'b', updatedAt: serverTimestamp() }),
    );
    // Les spectateurs ne jouent pas
    await assertFails(
      updateDoc(ref('s1'), { 'combatants.b.initiative': 2, lastActor: 'b', updatedAt: serverTimestamp() }),
    );
  });

  it('le joueur dont c’est le tour le termine', async () => {
    await assertFails(updateDoc(ref('p2'), { turn: 1, lastActor: 'a', updatedAt: serverTimestamp() }));
    await assertFails(
      updateDoc(ref('p1'), { turn: 0, round: 1, lastActor: 'a', updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(ref('p1'), { turn: 2, round: 5, lastActor: 'a', updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(
      updateDoc(ref('p1'), {
        turn: 1,
        'combatants.a.effects': [{ id: 'e', name: 'Béni', rounds: 1 }],
        lastActor: 'a',
        updatedAt: serverTimestamp(),
      }),
    );
    // Ce n'est plus son tour
    await assertFails(updateDoc(ref('p1'), { turn: 2, lastActor: 'a', updatedAt: serverTimestamp() }));
  });

  it('un combattant cache ne peut pas porter de nom (quand un joueur ecrit)', async () => {
    await assertFails(
      updateDoc(ref('p2'), {
        'combatants.b.initiative': 4,
        'combatants.b.hidden': true,
        lastActor: 'b',
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('initiative du systeme', () => {
  beforeEach(seed);
  it('expression optionnelle bornee', async () => {
    const sys = (initiative: unknown) => ({
      version: 1,
      fields: [],
      layout: { tabs: [] },
      creation: { enabled: false, steps: [], abilities: null },
      rolls: [],
      tokenBar: null,
      initiative,
      updatedAt: serverTimestamp(),
    });
    const r = doc(fs(env, 'gm'), 'campaigns', CID, 'system', 'main');
    await assertSucceeds(setDoc(r, sys('1d20 + @dex.mod')));
    await assertSucceeds(setDoc(r, sys(null)));
    await assertFails(setDoc(r, sys(42)));
  });
});
