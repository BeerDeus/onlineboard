import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const CID = 'camp1';
const CODE = 'abcdefghjk23';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-onlineboard',
    firestore: { rules: readFileSync(resolve(import.meta.dirname, '../firestore.rules'), 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

const member = (role: string, inviteCode: string | null = null) => ({
  role,
  displayName: role,
  photoURL: null,
  color: '#e9b949',
  inviteCode,
  joinedAt: serverTimestamp(),
});

async function createCampaign(db: Firestore, uid: string, maxPlayers = 2) {
  const b = writeBatch(db);
  b.set(doc(db, 'campaigns', CID), {
    name: 'Valcendre',
    description: '',
    coverUrl: null,
    ownerId: uid,
    memberIds: [uid],
    maxPlayers,
    playerCount: 0,
    status: 'prep',
    session: { title: '', scheduledAt: null, startedAt: null },
    system: { template: 'd20' },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  b.set(doc(db, 'campaigns', CID, 'members', uid), member('gm'));
  return b.commit();
}

async function createInvite(db: Firestore, uid: string, extra: Record<string, unknown> = {}) {
  return setDoc(doc(db, 'campaigns', CID, 'invites', CODE), {
    campaignId: CID,
    campaignName: 'Valcendre',
    role: 'player',
    label: '',
    maxUses: 0,
    uses: 0,
    expiresAt: null,
    active: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    ...extra,
  });
}

function join(db: Firestore, uid: string, role = 'player', code = CODE) {
  const b = writeBatch(db);
  b.set(doc(db, 'campaigns', CID, 'members', uid), member(role, code));
  b.update(doc(db, 'campaigns', CID), {
    memberIds: arrayUnion(uid),
    playerCount: increment(role === 'player' ? 1 : 0),
  });
  b.update(doc(db, 'campaigns', CID, 'invites', code), { uses: increment(1) });
  return b.commit();
}

async function setup(maxPlayers = 2, invite: Record<string, unknown> = {}) {
  await assertSucceeds(createCampaign(as('gm'), 'gm', maxPlayers));
  await assertSucceeds(createInvite(as('gm'), 'gm', invite));
}

describe('users', () => {
  it('chacun ne lit/ecrit que son profil', async () => {
    const profile = {
      displayName: 'Alice',
      photoURL: null,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), profile));
    await assertFails(setDoc(doc(as('bob'), 'users', 'alice'), profile));
    await assertFails(getDoc(doc(as('bob'), 'users', 'alice')));
    await assertFails(getDoc(doc(anon(), 'users', 'alice')));
  });
});

describe('campaigns', () => {
  it('creation par un utilisateur connecte, avec son membre MJ', async () => {
    await assertSucceeds(createCampaign(as('gm'), 'gm'));
  });

  it('refuse une creation sans le membre MJ dans le batch', async () => {
    const db = as('gm');
    await assertFails(
      setDoc(doc(db, 'campaigns', CID), {
        name: 'x',
        description: '',
        coverUrl: null,
        ownerId: 'gm',
        memberIds: ['gm'],
        maxPlayers: 4,
        playerCount: 0,
        status: 'prep',
        session: { title: '', scheduledAt: null, startedAt: null },
        system: { template: 'd20' },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuse de creer une campagne au nom de quelqu’un d’autre', async () => {
    await assertFails(createCampaign(as('mallory'), 'gm'));
  });

  it('un non-membre ne lit pas la campagne', async () => {
    await setup();
    await assertSucceeds(getDoc(doc(as('gm'), 'campaigns', CID)));
    await assertFails(getDoc(doc(as('stranger'), 'campaigns', CID)));
  });

  it('le MJ modifie les parametres, pas un joueur', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID), { name: 'Nouveau', updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(as('p1'), 'campaigns', CID), { name: 'Hack', updatedAt: serverTimestamp() }),
    );
  });

  it('le MJ ne peut pas baisser maxPlayers sous le nombre de joueurs', async () => {
    await setup(3);
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(join(as('p2'), 'p2'));
    await assertFails(
      updateDoc(doc(as('gm'), 'campaigns', CID), { maxPlayers: 1, updatedAt: serverTimestamp() }),
    );
  });

  it('seul le proprietaire supprime', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertFails(deleteDoc(doc(as('p1'), 'campaigns', CID)));
    await assertSucceeds(deleteDoc(doc(as('gm'), 'campaigns', CID)));
  });
});

describe('sessions', () => {
  it('le MJ planifie et lance la partie, pas un joueur', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    const at = Timestamp.fromMillis(Date.now() + 3600_000);
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID), {
        session: { title: 'Session 1', scheduledAt: at, startedAt: null },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('p1'), 'campaigns', CID), {
        status: 'live',
        session: { title: 'Session 1', scheduledAt: at, startedAt: serverTimestamp() },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID), {
        status: 'live',
        session: { title: 'Session 1', scheduledAt: at, startedAt: serverTimestamp() },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuse une session mal formee', async () => {
    await setup();
    await assertFails(
      updateDoc(doc(as('gm'), 'campaigns', CID), {
        session: { title: 'x', scheduledAt: 'demain', startedAt: null },
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('invitations', () => {
  it('seul un MJ cree / liste les invitations', async () => {
    await assertSucceeds(createCampaign(as('gm'), 'gm'));
    await assertFails(createInvite(as('stranger'), 'stranger'));
    await assertSucceeds(createInvite(as('gm'), 'gm'));
    await assertSucceeds(getDocs(collection(as('gm'), 'campaigns', CID, 'invites')));
    await assertFails(getDocs(collection(as('stranger'), 'campaigns', CID, 'invites')));
  });

  it('une personne connectee lit une invitation par son code', async () => {
    await setup();
    await assertSucceeds(getDoc(doc(as('stranger'), 'campaigns', CID, 'invites', CODE)));
    await assertFails(getDoc(doc(anon(), 'campaigns', CID, 'invites', CODE)));
  });

  it('rejoindre via une invitation valide', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(getDoc(doc(as('p1'), 'campaigns', CID)));
  });

  it('rejoindre en spectateur ne compte pas comme joueur', async () => {
    await setup(1, { role: 'spectator' });
    await assertSucceeds(join(as('s1'), 's1', 'spectator'));
    await assertFails(join(as('s2'), 's2', 'player'));
  });

  it('refuse de rejoindre au-dela du nombre max de joueurs', async () => {
    await setup(1);
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertFails(join(as('p2'), 'p2'));
  });

  it('refuse une invitation desactivee, expiree ou epuisee', async () => {
    await setup(5, { active: false });
    await assertFails(join(as('p1'), 'p1'));

    await env.clearFirestore();
    await setup(5, { expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    await assertFails(join(as('p1'), 'p1'));

    await env.clearFirestore();
    await setup(5, { maxUses: 1 });
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertFails(join(as('p2'), 'p2'));
  });

  it('refuse de s’auto-attribuer un role different de l’invitation', async () => {
    await setup();
    await assertFails(join(as('p1'), 'p1', 'cogm'));
  });

  it('refuse de rejoindre sans consommer l’invitation', async () => {
    await setup();
    const db = as('p1');
    const b = writeBatch(db);
    b.set(doc(db, 'campaigns', CID, 'members', 'p1'), member('player', CODE));
    b.update(doc(db, 'campaigns', CID), { memberIds: arrayUnion('p1'), playerCount: increment(1) });
    await assertFails(b.commit());
  });

  it('refuse d’ajouter quelqu’un d’autre', async () => {
    await setup();
    const db = as('p1');
    const b = writeBatch(db);
    b.set(doc(db, 'campaigns', CID, 'members', 'p1'), member('player', CODE));
    b.update(doc(db, 'campaigns', CID), { memberIds: arrayUnion('p1', 'friend'), playerCount: increment(1) });
    b.update(doc(db, 'campaigns', CID, 'invites', CODE), { uses: increment(1) });
    await assertFails(b.commit());
  });
});

describe('membres', () => {
  function remove(db: Firestore, uid: string, wasPlayer = true) {
    const b = writeBatch(db);
    b.delete(doc(db, 'campaigns', CID, 'members', uid));
    b.update(doc(db, 'campaigns', CID), {
      memberIds: arrayRemove(uid),
      playerCount: increment(wasPlayer ? -1 : 0),
    });
    return b.commit();
  }

  it('un joueur quitte la campagne', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(remove(as('p1'), 'p1'));
    await assertFails(getDoc(doc(as('p1'), 'campaigns', CID)));
  });

  it('le MJ exclut un joueur ; un joueur ne peut exclure personne', async () => {
    await setup(3);
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(join(as('p2'), 'p2'));
    await assertFails(remove(as('p1'), 'p2'));
    await assertSucceeds(remove(as('gm'), 'p2'));
  });

  it('personne ne peut retirer le proprietaire', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertFails(remove(as('gm'), 'gm', false));
  });

  it('le MJ change un role, un joueur ne peut pas se promouvoir', async () => {
    await setup(3);
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertFails(updateDoc(doc(as('p1'), 'campaigns', CID, 'members', 'p1'), { role: 'cogm' }));
    const db = as('gm');
    const b = writeBatch(db);
    b.update(doc(db, 'campaigns', CID, 'members', 'p1'), { role: 'spectator' });
    b.update(doc(db, 'campaigns', CID), { playerCount: increment(-1) });
    await assertSucceeds(b.commit());
  });

  it('un membre edite sa presentation', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(
      updateDoc(doc(as('p1'), 'campaigns', CID, 'members', 'p1'), {
        displayName: 'Aragorn',
        color: '#7cc08a',
      }),
    );
    await assertFails(updateDoc(doc(as('p1'), 'campaigns', CID, 'members', 'gm'), { displayName: 'Hack' }));
  });
});

describe('bibliotheque (assets & dossiers)', () => {
  const asset = (uid: string, id = 'a1', extra: Record<string, unknown> = {}) => ({
    name: 'carte.webp',
    kind: 'image',
    mime: 'image/webp',
    size: 1234,
    storagePath: `campaigns/${CID}/assets/${id}/carte.webp`,
    url: 'https://example.test/carte.webp',
    thumbPath: null,
    thumbUrl: null,
    width: 100,
    height: 80,
    duration: null,
    folderId: null,
    tags: [],
    uploadedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...extra,
  });

  it('le MJ ajoute, renomme, supprime ; les joueurs ne voient pas la bibliotheque', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    await assertSucceeds(setDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1'), asset('gm')));
    await assertFails(setDoc(doc(as('p1'), 'campaigns', CID, 'assets', 'a2'), asset('p1', 'a2')));
    await assertFails(getDoc(doc(as('p1'), 'campaigns', CID, 'assets', 'a1')));
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1'), {
        name: 'Carte du monde',
        tags: ['monde'],
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1'), { size: 1, updatedAt: serverTimestamp() }),
    );
    // Vignette regeneree (modeles 3D) : seulement dans le dossier de l'asset
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1'), {
        thumbPath: `campaigns/${CID}/assets/a1/thumb.webp`,
        thumbUrl: 'https://x/thumb.webp',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1'), {
        thumbPath: `campaigns/${CID}/assets/a9/thumb.webp`,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(deleteDoc(doc(as('gm'), 'campaigns', CID, 'assets', 'a1')));
  });

  it('refuse un chemin Storage hors de la campagne / de l’asset', async () => {
    await setup();
    await assertFails(
      setDoc(
        doc(as('gm'), 'campaigns', CID, 'assets', 'a1'),
        asset('gm', 'a1', { storagePath: 'campaigns/autre/assets/a1/x.webp' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('gm'), 'campaigns', CID, 'assets', 'a1'),
        asset('gm', 'a1', { storagePath: `campaigns/${CID}/assets/a2/x.webp` }),
      ),
    );
  });

  it('dossiers : MJ uniquement', async () => {
    await setup();
    await assertSucceeds(join(as('p1'), 'p1'));
    const folder = { name: 'Cartes', parentId: null, createdAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as('gm'), 'campaigns', CID, 'assetFolders', 'f1'), folder));
    await assertFails(setDoc(doc(as('p1'), 'campaigns', CID, 'assetFolders', 'f2'), folder));
    await assertFails(
      setDoc(doc(as('gm'), 'campaigns', CID, 'assetFolders', 'f3'), { ...folder, parentId: 'f3' }),
    );
    await assertSucceeds(
      updateDoc(doc(as('gm'), 'campaigns', CID, 'assetFolders', 'f1'), { name: 'Cartes du monde' }),
    );
  });
});
