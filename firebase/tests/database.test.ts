import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CID, makeEnv } from './helpers';

let env: RulesTestEnvironment;
const KEY = 'k'.repeat(40);

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearDatabase());

const db = (uid: string | null) =>
  (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();

async function bootstrap() {
  await assertSucceeds(db('gm').ref(`owners/${CID}`).set('gm'));
  await assertSucceeds(db('gm').ref(`rtdbKeys/${CID}`).set(KEY));
  await assertSucceeds(db('gm').ref(`members/${CID}/gm`).set(KEY));
}

describe('realtime database', () => {
  it('seul le premier proprietaire enregistre la cle', async () => {
    await bootstrap();
    await assertFails(db('mallory').ref(`owners/${CID}`).set('mallory'));
    await assertFails(db('mallory').ref(`rtdbKeys/${CID}`).set('m'.repeat(40)));
    await assertFails(db('mallory').ref(`rtdbKeys/${CID}`).once('value'));
  });

  it('un membre avec la bonne cle accede aux canaux, pas les autres', async () => {
    await bootstrap();
    await assertSucceeds(db('p1').ref(`members/${CID}/p1`).set(KEY));
    await assertFails(db('mallory').ref(`members/${CID}/mallory`).set('faux'.repeat(10)));
    await assertFails(db('mallory').ref(`members/${CID}/p1`).set(KEY));
    await assertSucceeds(db('p1').ref(`live/${CID}`).once('value'));
    await assertFails(db('mallory').ref(`live/${CID}`).once('value'));
    await assertSucceeds(
      db('p1').ref(`live/${CID}/presence/p1`).set({ name: 'Alice', color: '#fff', at: 1 }),
    );
    await assertFails(db('p1').ref(`live/${CID}/presence/p2`).set({ name: 'Bob', color: '#fff', at: 1 }));
    await assertFails(
      db('mallory').ref(`live/${CID}/presence/mallory`).set({ name: 'M', color: '#fff', at: 1 }),
    );
  });

  it('rotation de la cle : les anciens membres perdent l’acces', async () => {
    await bootstrap();
    await db('p1').ref(`members/${CID}/p1`).set(KEY);
    await assertSucceeds(db('gm').ref(`rtdbKeys/${CID}`).set('n'.repeat(40)));
    await assertFails(db('p1').ref(`live/${CID}`).once('value'));
  });

  it('drag, curseurs, pings : chacun les siens', async () => {
    await bootstrap();
    await db('p1').ref(`members/${CID}/p1`).set(KEY);
    await db('p2').ref(`members/${CID}/p2`).set(KEY);
    await assertSucceeds(db('p1').ref(`live/${CID}/drag/s1/t1`).set({ x: 1, y: 2, by: 'p1' }));
    await assertFails(db('p2').ref(`live/${CID}/drag/s1/t1`).remove());
    await assertFails(db('p2').ref(`live/${CID}/drag/s1/t2`).set({ x: 1, y: 2, by: 'p1' }));
    await assertSucceeds(db('p1').ref(`live/${CID}/drag/s1/t1`).remove());
    await assertSucceeds(db('p1').ref(`live/${CID}/cursors/s1/p1`).set({ x: 1, y: 2 }));
    await assertFails(db('p1').ref(`live/${CID}/cursors/s1/p1`).set({ x: 'a', y: 2 }));
    await assertSucceeds(db('p1').ref(`live/${CID}/pings/s1/a`).set({ x: 1, y: 2, by: 'p1', color: '#fff' }));
    await assertFails(db('p2').ref(`live/${CID}/pings/s1/a`).remove());
    await assertSucceeds(db('p1').ref(`live/${CID}/pings/s1/a`).remove());
  });
});
