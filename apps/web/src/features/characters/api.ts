import {
  bindSelf,
  type CharacterData,
  computeSheet,
  type ListField,
  type ListRow,
  type RuleSystem,
  rowContext,
} from '@onlineboard/engine';
import type { Actor, ActorKind, ActorSecret, WithId } from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { type Audience, type Author, sendRoll } from '@/features/table/api';
import { db, storage } from '@/lib/firebase';

const actorsCol = (cid: string) => collection(db, 'campaigns', cid, 'actors');
const actorRef = (cid: string, aid: string) => doc(db, 'campaigns', cid, 'actors', aid);
const secretRef = (cid: string, aid: string) => doc(db, 'campaigns', cid, 'actors', aid, 'private', 'gm');

export function subscribeActors(
  cid: string,
  uid: string,
  isGM: boolean,
  cb: (list: WithId<Actor>[]) => void,
  onError: (e: Error) => void,
) {
  const q = isGM ? actorsCol(cid) : query(actorsCol(cid), where('readers', 'array-contains-any', ['*', uid]));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data({ serverTimestamps: 'estimate' }) as Actor),
      }));
      list.sort((a, b) =>
        a.kind === b.kind ? a.name.localeCompare(b.name, 'fr') : a.kind === 'pc' ? -1 : 1,
      );
      cb(list);
    },
    onError,
  );
}

export function subscribeActor(
  cid: string,
  aid: string,
  cb: (a: WithId<Actor> | null) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    actorRef(cid, aid),
    (snap) =>
      cb(snap.exists() ? { id: snap.id, ...(snap.data({ serverTimestamps: 'estimate' }) as Actor) } : null),
    onError,
  );
}

export interface NewActorInput {
  name: string;
  kind: ActorKind;
  ownerIds: string[];
  /** Visible de toute la table ? (sinon : proprietaires + MJ) */
  shared: boolean;
  portraitUrl: string | null;
  data: CharacterData;
  inventory?: unknown[];
  tags?: string[];
}

export async function createActor(cid: string, uid: string, input: NewActorInput): Promise<string> {
  const readers = input.shared ? ['*'] : [...new Set(input.ownerIds)];
  const docRef = await addDoc(actorsCol(cid), {
    name: input.name.trim().slice(0, 80),
    kind: input.kind,
    portraitUrl: input.portraitUrl,
    ownerIds: input.ownerIds,
    readers,
    data: JSON.parse(JSON.stringify(input.data)),
    ...(input.inventory ? { inventory: JSON.parse(JSON.stringify(input.inventory)) } : {}),
    ...(input.tags ? { tags: input.tags.slice(0, 12) } : {}),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export type ActorPatch = Partial<
  Pick<Actor, 'name' | 'portraitUrl' | 'data' | 'ownerIds' | 'readers' | 'kind' | 'tags'>
>;

export function updateActor(cid: string, aid: string, patch: ActorPatch) {
  const p: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
  if (patch.data) p.data = JSON.parse(JSON.stringify(patch.data));
  return updateDoc(actorRef(cid, aid), p);
}

/** Copie d'une fiche (PNJ en serie : gobelins, gardes…). */
export function duplicateActor(cid: string, uid: string, a: WithId<Actor>) {
  const base = a.name.replace(/\s+\(\d+\)$/, '');
  const n = Number(/\((\d+)\)$/.exec(a.name)?.[1] ?? 1) + 1;
  return createActor(cid, uid, {
    name: `${base} (${n})`.slice(0, 80),
    kind: a.kind,
    ownerIds: a.ownerIds,
    shared: a.readers.includes('*'),
    portraitUrl: a.portraitUrl,
    data: a.data as CharacterData,
    inventory: a.inventory ?? [],
    tags: a.tags ?? [],
  });
}

/** Met a jour un seul champ (ecriture ciblee : pas d'ecrasement des autres champs). */
export function updateActorField(cid: string, aid: string, fieldId: string, value: unknown) {
  return updateDoc(actorRef(cid, aid), {
    [`data.${fieldId}`]: JSON.parse(JSON.stringify(value)),
    updatedAt: serverTimestamp(),
  });
}

/** Supprime la fiche (et, pour le MJ, ses notes secretes). */
export async function deleteActor(cid: string, aid: string, isGM = false) {
  if (isGM) await deleteDoc(secretRef(cid, aid)).catch(() => {});
  await deleteDoc(actorRef(cid, aid));
}

export function subscribeActorSecret(cid: string, aid: string, cb: (s: ActorSecret | null) => void) {
  return onSnapshot(
    secretRef(cid, aid),
    (snap) => cb(snap.exists() ? (snap.data() as ActorSecret) : null),
    () => cb(null),
  );
}

export function saveActorSecret(cid: string, aid: string, notes: string) {
  return setDoc(secretRef(cid, aid), { notes: notes.slice(0, 20000) });
}

/** Depose un portrait (redimensionne en WebP 512 px) et renvoie son URL. */
export async function uploadPortrait(cid: string, uid: string, file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 });
  const path = `campaigns/${cid}/portraits/${uid}/${Date.now()}.webp`;
  const snap = await uploadBytes(storageRef(storage, path), blob, {
    contentType: 'image/webp',
    cacheControl: 'public, max-age=31536000, immutable',
  });
  return getDownloadURL(snap.ref);
}

// ---------- Jets depuis la fiche ----------

export interface SheetRollRequest {
  expression: string;
  label: string;
  /** Ligne de tableau pour les jets @row.* */
  row?: { field: ListField; row: ListRow };
}

export function rollFromSheet(
  cid: string,
  author: Author,
  system: RuleSystem,
  actor: WithId<Actor>,
  req: SheetRollRequest,
  audience?: Audience,
) {
  const computed = computeSheet(system, actor.data as CharacterData);
  const context = req.row ? rowContext(computed.context, req.row.row) : computed.context;
  return sendRoll(cid, author, req.expression, `${actor.name} — ${req.label}`, audience, context);
}

export { bindSelf };
