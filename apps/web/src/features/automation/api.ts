import type {
  ChatMessage,
  RegionDoc,
  ScriptDoc,
  TriggerAction,
  TriggerDoc,
  WithId,
} from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

type Unsub = () => void;
type OnError = (e: Error) => void;

const regionsCol = (cid: string, sid: string) => collection(db, 'campaigns', cid, 'scenes', sid, 'regions');
const triggersCol = (cid: string) => collection(db, 'campaigns', cid, 'triggers');
const scriptsCol = (cid: string) => collection(db, 'campaigns', cid, 'scripts');

const withIds = <T>(snap: { docs: Array<{ id: string; data: (o?: object) => unknown }> }) =>
  snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as T) })) as WithId<T>[];

// ======================= Regions =======================

export function subscribeRegions(
  cid: string,
  sid: string,
  cb: (l: WithId<RegionDoc>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(regionsCol(cid, sid), (s) => cb(withIds<RegionDoc>(s)), onError);
}

export async function addRegion(cid: string, sid: string, name: string, points: number[], color = '#dc4f2f') {
  const ref = doc(regionsCol(cid, sid));
  await setDoc(ref, {
    name: name.slice(0, 80) || 'Région',
    points: points.slice(0, 128).map((v) => Math.round(v * 10) / 10),
    color,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export function updateRegion(
  cid: string,
  sid: string,
  rid: string,
  patch: Partial<Pick<RegionDoc, 'name' | 'color' | 'points'>>,
) {
  const clean: Record<string, unknown> = {};
  if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 80) || 'Région';
  if (patch.color !== undefined) clean.color = patch.color;
  if (patch.points !== undefined) clean.points = patch.points.slice(0, 128);
  return updateDoc(doc(regionsCol(cid, sid), rid), clean);
}

export function deleteRegion(cid: string, sid: string, rid: string) {
  return deleteDoc(doc(regionsCol(cid, sid), rid));
}

/** Duplication de scene : memes identifiants (les declencheurs « toutes scenes » suivent). */
export async function copyRegions(cid: string, from: string, to: string) {
  const snap = await getDocs(regionsCol(cid, from));
  if (!snap.size) return;
  const b = writeBatch(db);
  for (const d of snap.docs)
    b.set(doc(regionsCol(cid, to), d.id), { ...d.data(), createdAt: serverTimestamp() });
  await b.commit();
}

export async function purgeRegions(cid: string, sid: string) {
  const snap = await getDocs(regionsCol(cid, sid));
  for (const d of snap.docs) await deleteDoc(d.ref);
}

// ======================= Declencheurs =======================

export function subscribeTriggers(
  cid: string,
  cb: (l: WithId<TriggerDoc>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    triggersCol(cid),
    (s) => cb(withIds<TriggerDoc>(s).sort((a, b) => a.sortKey - b.sortKey)),
    onError,
  );
}

export type TriggerDraft = Pick<TriggerDoc, 'name' | 'enabled' | 'event' | 'condition' | 'actions'>;

function cleanTrigger(t: TriggerDraft) {
  return {
    name: t.name.trim().slice(0, 80) || 'Déclencheur',
    enabled: t.enabled,
    event: {
      type: t.event.type,
      regionId: t.event.regionId ?? null,
      sceneId: t.event.sceneId ?? null,
      wallId: t.event.wallId ?? null,
    },
    condition: {
      who: t.condition.who,
      name: t.condition.name.slice(0, 80),
      once: t.condition.once,
      chance: Math.min(100, Math.max(0, Math.round(t.condition.chance))),
    },
    actions: t.actions.slice(0, 12).map(cleanAction),
    updatedAt: serverTimestamp(),
  };
}

function cleanAction(a: TriggerAction): TriggerAction {
  switch (a.type) {
    case 'chat':
      return { type: 'chat', text: a.text.slice(0, 2000), secret: a.secret };
    case 'roll':
      return {
        type: 'roll',
        formula: a.formula.slice(0, 200),
        label: a.label.slice(0, 120),
        secret: a.secret,
      };
    case 'damage':
      return { type: 'damage', formula: a.formula.slice(0, 200), label: a.label.slice(0, 120) };
    default:
      return a;
  }
}

export async function createTrigger(cid: string, t: TriggerDraft): Promise<string> {
  const ref = doc(triggersCol(cid));
  await setDoc(ref, { ...cleanTrigger(t), fired: 0, sortKey: Date.now(), createdAt: serverTimestamp() });
  return ref.id;
}

export function saveTrigger(cid: string, tid: string, t: TriggerDraft) {
  return updateDoc(doc(triggersCol(cid), tid), cleanTrigger(t));
}

export function setTriggerEnabled(cid: string, tid: string, enabled: boolean) {
  return updateDoc(doc(triggersCol(cid), tid), { enabled, updatedAt: serverTimestamp() });
}

/** Compte le declenchement ; un declencheur « une fois » se desactive. */
export function markFired(cid: string, tid: string, once: boolean) {
  return updateDoc(doc(triggersCol(cid), tid), {
    fired: increment(1),
    ...(once ? { enabled: false } : {}),
    updatedAt: serverTimestamp(),
  });
}

export function deleteTrigger(cid: string, tid: string) {
  return deleteDoc(doc(triggersCol(cid), tid));
}

// ======================= Scripts =======================

export function subscribeScripts(cid: string, cb: (l: WithId<ScriptDoc>[]) => void, onError: OnError): Unsub {
  return onSnapshot(
    scriptsCol(cid),
    (s) => cb(withIds<ScriptDoc>(s).sort((a, b) => a.name.localeCompare(b.name, 'fr'))),
    onError,
  );
}

export async function createScript(cid: string, name: string, code: string): Promise<string> {
  const ref = doc(scriptsCol(cid));
  await setDoc(ref, {
    name: name.trim().slice(0, 80) || 'Script',
    code: code.slice(0, 20000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export function saveScript(cid: string, id: string, patch: { name?: string; code?: string }) {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 80) || 'Script';
  if (patch.code !== undefined) clean.code = patch.code.slice(0, 20000);
  return updateDoc(doc(scriptsCol(cid), id), clean);
}

export function deleteScript(cid: string, id: string) {
  return deleteDoc(doc(scriptsCol(cid), id));
}

// ======================= Chat (notes du MJ, jets critiques) =======================

const chatCol = (cid: string) => collection(db, 'campaigns', cid, 'chat');

/** Message systeme : public, ou visible des seuls `gmIds`. */
export function sendNote(
  cid: string,
  author: { uid: string; name: string; color: string },
  text: string,
  gmIds: string[] | null,
) {
  return addDoc(chatCol(cid), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'system',
    text: text.slice(0, 2000),
    roll: null,
    visibleTo: gmIds ? [...new Set([author.uid, ...gmIds])] : ['*'],
    whisperNames: gmIds ? ['MJ'] : [],
    createdAt: serverTimestamp(),
  });
}

/** Derniers messages (le MJ lit tout) : detection des jets critiques. */
export function subscribeRecentChat(
  cid: string,
  cb: (l: WithId<ChatMessage>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    query(chatCol(cid), orderBy('createdAt', 'desc'), limit(8)),
    (s) => cb(withIds<ChatMessage>(s)),
    onError,
  );
}
