import { launchStatuses, type ScenarioNode, unlinkEverywhere } from '@onlineboard/engine';
import type { JournalEntry, WithId } from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { showToPlayers } from '@/features/journal/api';
import { type Author, sendSystem, setActiveScene } from '@/features/table/api';
import { db } from '@/lib/firebase';

const col = (cid: string) => collection(db, 'campaigns', cid, 'scenario');

export type Graph = Record<string, ScenarioNode>;

export function subscribeScenario(cid: string, cb: (g: Graph) => void, onError: (e: Error) => void) {
  return onSnapshot(
    col(cid),
    (snap) => {
      const g: Graph = {};
      for (const d of snap.docs) {
        const { updatedAt: _u, ...n } = d.data() as ScenarioNode & { updatedAt: unknown };
        g[d.id] = n;
      }
      cb(g);
    },
    onError,
  );
}

function clean(n: ScenarioNode) {
  return {
    title: n.title.trim().slice(0, 120) || 'Sans titre',
    kind: n.kind,
    x: Math.round(n.x),
    y: Math.round(n.y),
    links: n.links.slice(0, 12).map((l) => ({ to: l.to, label: l.label.slice(0, 80) })),
    status: n.status,
    sceneId: n.sceneId,
    journalIds: n.journalIds.slice(0, 20),
    actorIds: n.actorIds.slice(0, 20),
    notes: n.notes.slice(0, 8000),
    updatedAt: serverTimestamp(),
  };
}

export async function createNode(cid: string, n: ScenarioNode): Promise<string> {
  const ref = doc(col(cid));
  await setDoc(ref, clean(n));
  return ref.id;
}

export function saveNode(cid: string, id: string, n: ScenarioNode) {
  return setDoc(doc(col(cid), id), clean(n));
}

export function moveNode(cid: string, id: string, x: number, y: number) {
  return updateDoc(doc(col(cid), id), { x: Math.round(x), y: Math.round(y), updatedAt: serverTimestamp() });
}

export async function deleteNode(cid: string, g: Graph, id: string) {
  const b = writeBatch(db);
  for (const [k, links] of Object.entries(unlinkEverywhere(g, id))) {
    b.update(doc(col(cid), k), { links, updatedAt: serverTimestamp() });
  }
  b.delete(doc(col(cid), id));
  await b.commit();
}

export function setStatus(cid: string, id: string, status: ScenarioNode['status']) {
  return updateDoc(doc(col(cid), id), { status, updatedAt: serverTimestamp() });
}

/**
 * « Lancer cette scene » : statuts, carte active, aides de jeu revelees (la premiere montree en grand),
 * annonce dans le chat.
 */
export async function launchNode(cid: string, g: Graph, id: string, author: Author) {
  const n = g[id];
  if (!n) return;
  const changes = launchStatuses(g, id);
  if (Object.keys(changes).length) {
    const b = writeBatch(db);
    for (const [k, status] of Object.entries(changes))
      b.update(doc(col(cid), k), { status, updatedAt: serverTimestamp() });
    await b.commit();
  }
  if (n.sceneId) await setActiveScene(cid, n.sceneId);
  let shown = false;
  for (const jid of n.journalIds) {
    const snap = await getDoc(doc(db, 'campaigns', cid, 'journal', jid));
    if (!snap.exists()) continue;
    const entry = { id: snap.id, ...(snap.data() as JournalEntry) } as WithId<JournalEntry>;
    if (!shown && entry.kind === 'handout') {
      await showToPlayers(cid, entry, true);
      shown = true;
    } else if (!entry.readers.includes('*')) {
      await updateDoc(snap.ref, { readers: ['*'], updatedAt: serverTimestamp() });
    }
  }
  await sendSystem(cid, author, `— ${n.title} —`).catch(() => {});
}

export async function purgeScenario(cid: string) {
  const snap = await getDocs(col(cid));
  for (const d of snap.docs) await deleteDoc(d.ref);
}
