import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { fs, makeEnv } from './helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const tpl = (uid: string, tid: string) => ({
  name: 'La crypte oubliée',
  description: 'Un donjon court pour 4 joueurs.',
  system: 'd20',
  coverUrl: null,
  authorId: uid,
  authorName: 'Morgane',
  archivePath: `templates/${uid}/${tid}/campaign.json`,
  archiveUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/a?alt=media&token=t',
  size: 1200,
  stats: { scenes: 1, tokens: 3, actors: 2, journal: 4, assets: 5, files: 5 },
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

describe('modèles communautaires', () => {
  it('l’auteur publie ; tout connecté lit ; anonyme non', async () => {
    await assertSucceeds(setDoc(doc(fs(env, 'gm'), 'templates', 't1'), tpl('gm', 't1')));
    await assertSucceeds(getDoc(doc(fs(env, 'autre'), 'templates', 't1')));
    await assertSucceeds(getDocs(collection(fs(env, 'autre'), 'templates')));
    await assertFails(getDoc(doc(fs(env, null), 'templates', 't1')));
  });

  it('refuse de publier au nom d’un autre ou avec une archive ailleurs', async () => {
    await assertFails(setDoc(doc(fs(env, 'p1'), 'templates', 't1'), tpl('gm', 't1')));
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'templates', 't1'), {
        ...tpl('gm', 't1'),
        archivePath: 'templates/gm/t2/campaign.json',
      }),
    );
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'templates', 't1'), {
        ...tpl('gm', 't1'),
        createdAt: Timestamp.fromMillis(0),
      }),
    );
    await assertFails(
      setDoc(doc(fs(env, 'gm'), 'templates', 't1'), { ...tpl('gm', 't1'), size: 50_000_000 }),
    );
    await assertFails(setDoc(doc(fs(env, 'gm'), 'templates', 't1'), { ...tpl('gm', 't1'), extra: 1 }));
  });

  it('seul l’auteur modifie ou retire', async () => {
    await assertSucceeds(setDoc(doc(fs(env, 'gm'), 'templates', 't1'), tpl('gm', 't1')));
    await assertSucceeds(
      updateDoc(doc(fs(env, 'gm'), 'templates', 't1'), { name: 'Crypte v2', updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(fs(env, 'p1'), 'templates', 't1'), { name: 'Volé', updatedAt: serverTimestamp() }),
    );
    await assertFails(deleteDoc(doc(fs(env, 'p1'), 'templates', 't1')));
    await assertSucceeds(deleteDoc(doc(fs(env, 'gm'), 'templates', 't1')));
  });
});
