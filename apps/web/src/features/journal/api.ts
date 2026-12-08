import { ensureSecretIds, excerpt, publicSource } from '@onlineboard/engine';
import type { JournalEntry, JournalKind, JournalSecret, Showcase, WithId } from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { nanoid } from 'nanoid';
import { db } from '@/lib/firebase';

const col = (cid: string) => collection(db, 'campaigns', cid, 'journal');
const entryRef = (cid: string, id: string) => doc(db, 'campaigns', cid, 'journal', id);
const secretRef = (cid: string, id: string) => doc(db, 'campaigns', cid, 'journal', id, 'private', 'gm');
const stateRef = (cid: string) => doc(db, 'campaigns', cid, 'state', 'live');

export function subscribeJournal(
  cid: string,
  uid: string,
  isGM: boolean,
  cb: (list: WithId<JournalEntry>[]) => void,
  onError: (e: Error) => void,
) {
  const q = isGM ? col(cid) : query(col(cid), where('readers', 'array-contains-any', ['*', uid]));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data({ serverTimestamps: 'estimate' }) as JournalEntry),
      }));
      list.sort(
        (a, b) =>
          a.folder.localeCompare(b.folder, 'fr') || a.title.localeCompare(b.title, 'fr', { numeric: true }),
      );
      cb(list);
    },
    onError,
  );
}

export function subscribeJournalSecret(cid: string, id: string, cb: (s: JournalSecret | null) => void) {
  return onSnapshot(
    secretRef(cid, id),
    (snap) => cb(snap.exists() ? (snap.data() as JournalSecret) : null),
    () => cb(null),
  );
}

export interface NewEntryInput {
  title: string;
  kind: JournalKind;
  folder?: string;
  readers?: string[];
}

/** Cree une page / aide de jeu (MJ) avec sa source secrete vide. */
export async function createGMEntry(cid: string, uid: string, input: NewEntryInput): Promise<string> {
  const ref = doc(col(cid));
  const batch = writeBatch(db);
  batch.set(ref, {
    title: input.title.trim().slice(0, 120) || 'Sans titre',
    kind: input.kind,
    folder: (input.folder ?? '').slice(0, 60),
    imageUrl: null,
    content: '',
    readers: input.readers ?? [],
    ownerIds: [],
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(secretRef(cid, ref.id), { source: '', revealed: [] });
  await batch.commit();
  return ref.id;
}

/** Note de joueur : personnelle (readers = [moi]) ou partagee avec le groupe. */
export async function createNote(cid: string, uid: string, shared: boolean): Promise<string> {
  const r = await addDoc(col(cid), {
    title: shared ? 'Note du groupe' : 'Note personnelle',
    kind: 'note',
    folder: '',
    imageUrl: null,
    content: '',
    readers: shared ? ['*'] : [uid],
    ownerIds: [uid],
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return r.id;
}

export interface GMEntryDraft {
  title: string;
  kind: JournalKind;
  folder: string;
  imageUrl: string | null;
  readers: string[];
  source: string;
  revealed: string[];
}

/** Enregistre une page du MJ : source complete en prive, version publiee dans le document. */
export async function saveGMEntry(cid: string, id: string, draft: GMEntryDraft): Promise<string> {
  const source = ensureSecretIds(draft.source, () => nanoid(8)).slice(0, 100000);
  const content = publicSource(source, draft.revealed).slice(0, 60000);
  const batch = writeBatch(db);
  batch.update(entryRef(cid, id), {
    title: draft.title.trim().slice(0, 120) || 'Sans titre',
    kind: draft.kind,
    folder: draft.folder.trim().slice(0, 60),
    imageUrl: draft.imageUrl,
    readers: draft.readers,
    content,
    updatedAt: serverTimestamp(),
  });
  batch.set(secretRef(cid, id), { source, revealed: draft.revealed.slice(0, 100) });
  await batch.commit();
  return source;
}

export function saveNote(
  cid: string,
  id: string,
  patch: Partial<Pick<JournalEntry, 'title' | 'content' | 'readers' | 'folder'>>,
) {
  return updateDoc(entryRef(cid, id), { ...patch, updatedAt: serverTimestamp() });
}

export async function deleteEntry(cid: string, id: string, isGM: boolean) {
  if (isGM) await deleteDoc(secretRef(cid, id)).catch(() => {});
  await deleteDoc(entryRef(cid, id));
}

/** Partage avec toute la table puis affiche en plein ecran chez les joueurs. */
export async function showToPlayers(cid: string, entry: WithId<JournalEntry>, alsoShare = true) {
  if (alsoShare && !entry.readers.includes('*')) {
    await updateDoc(entryRef(cid, entry.id), { readers: ['*'], updatedAt: serverTimestamp() });
  }
  const showcase: Showcase = {
    title: entry.title.slice(0, 120),
    imageUrl: entry.imageUrl,
    text: entry.content.slice(0, 6000),
    journalId: entry.id,
    nonce: Date.now(),
  };
  await setDoc(stateRef(cid), { showcase }, { merge: true });
}

/** Affiche une simple image (bibliotheque) aux joueurs. */
export function showImage(cid: string, title: string, imageUrl: string) {
  const showcase: Showcase = {
    title: title.slice(0, 120),
    imageUrl,
    text: '',
    journalId: null,
    nonce: Date.now(),
  };
  return setDoc(stateRef(cid), { showcase }, { merge: true });
}

export function clearShowcase(cid: string) {
  return setDoc(stateRef(cid), { showcase: null }, { merge: true });
}

/** Suppression de campagne. */
export async function purgeJournal(cid: string) {
  const snap = await getDocs(col(cid));
  for (const d of snap.docs) await deleteEntry(cid, d.id, true);
}

export { excerpt };
