import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { type FirebaseStorage, getBytes, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const CID = 'camp1';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-onlineboard',
    firestore: { rules: readFileSync(resolve(import.meta.dirname, '../firestore.rules'), 'utf8') },
    storage: { rules: readFileSync(resolve(import.meta.dirname, '../storage.rules'), 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearStorage();
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role] of [
      ['gm', 'gm'],
      ['p1', 'player'],
    ] as const) {
      await setDoc(doc(db as never, 'campaigns', CID, 'members', uid), { role });
    }
  });
});

const st = (uid: string | null) =>
  (uid
    ? env.authenticatedContext(uid)
    : env.unauthenticatedContext()
  ).storage() as unknown as FirebaseStorage;
const bytes = (n: number) => new Uint8Array(n);
const path = `campaigns/${CID}/assets/a1/carte.webp`;

describe('storage', () => {
  it('le MJ upload une image, les membres la lisent, pas les etrangers', async () => {
    await assertSucceeds(uploadBytes(ref(st('gm'), path), bytes(100), { contentType: 'image/webp' }));
    await assertSucceeds(getBytes(ref(st('p1'), path)));
    await assertFails(getBytes(ref(st('stranger'), path)));
    await assertFails(getBytes(ref(st(null), path)));
  });

  it('un joueur ne peut pas uploader dans la campagne', async () => {
    await assertFails(uploadBytes(ref(st('p1'), path), bytes(100), { contentType: 'image/webp' }));
  });

  it('refuse les types non autorises', async () => {
    await assertFails(
      uploadBytes(ref(st('gm'), `campaigns/${CID}/assets/a1/x.html`), bytes(10), {
        contentType: 'text/html',
      }),
    );
    await assertSucceeds(
      uploadBytes(ref(st('gm'), `campaigns/${CID}/assets/a2/m.glb`), bytes(10), {
        contentType: 'model/gltf-binary',
      }),
    );
    await assertSucceeds(
      uploadBytes(ref(st('gm'), `campaigns/${CID}/assets/a3/s.ogg`), bytes(10), { contentType: 'audio/ogg' }),
    );
  });

  it('refuse un fichier trop lourd', async () => {
    await assertFails(
      uploadBytes(ref(st('gm'), `campaigns/${CID}/assets/a1/big.png`), bytes(26 * 1024 * 1024), {
        contentType: 'image/png',
      }),
    );
  });

  it('avatar : chacun le sien', async () => {
    await assertSucceeds(
      uploadBytes(ref(st('p1'), 'users/p1/avatar.webp'), bytes(10), { contentType: 'image/webp' }),
    );
    await assertFails(
      uploadBytes(ref(st('p1'), 'users/gm/avatar.webp'), bytes(10), { contentType: 'image/webp' }),
    );
  });

  it('modèles : l’auteur dépose archive et fichiers, tout connecté les lit', async () => {
    const base = 'templates/gm/tpl1';
    await assertSucceeds(
      uploadBytes(ref(st('gm'), `${base}/campaign.json`), bytes(50), { contentType: 'application/json' }),
    );
    await assertSucceeds(
      uploadBytes(ref(st('gm'), `${base}/files/assets/a1/carte.webp`), bytes(50), {
        contentType: 'image/webp',
      }),
    );
    await assertSucceeds(getBytes(ref(st('stranger'), `${base}/campaign.json`)));
    await assertFails(getBytes(ref(st(null), `${base}/campaign.json`)));
    // Pas dans le dossier d'un autre, pas de type arbitraire
    await assertFails(
      uploadBytes(ref(st('p1'), `${base}/campaign.json`), bytes(50), { contentType: 'application/json' }),
    );
    await assertFails(
      uploadBytes(ref(st('gm'), `${base}/page.html`), bytes(50), { contentType: 'text/html' }),
    );
  });
});
