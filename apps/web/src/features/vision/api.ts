import type { LightDoc, WallDoc, WithId } from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

type OnError = (e: Error) => void;

const wallsCol = (cid: string, sid: string) => collection(db, 'campaigns', cid, 'scenes', sid, 'walls');
const lightsCol = (cid: string, sid: string) => collection(db, 'campaigns', cid, 'scenes', sid, 'lights');
const r1 = (v: number) => Math.round(v * 10) / 10;

export function subscribeWalls(
  cid: string,
  sid: string,
  cb: (l: WithId<WallDoc>[]) => void,
  onError: OnError,
) {
  return onSnapshot(
    wallsCol(cid, sid),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as WallDoc) }))),
    onError,
  );
}

export function subscribeLights(
  cid: string,
  sid: string,
  cb: (l: WithId<LightDoc>[]) => void,
  onError: OnError,
) {
  return onSnapshot(
    lightsCol(cid, sid),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as LightDoc) }))),
    onError,
  );
}

/** Ajoute des murs par lots (trace en chaine). Renvoie les ids. */
export async function addWalls(cid: string, sid: string, walls: WallDoc[]): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < walls.length; i += 400) {
    const b = writeBatch(db);
    for (const w of walls.slice(i, i + 400)) {
      const ref = doc(wallsCol(cid, sid));
      ids.push(ref.id);
      b.set(ref, { ...w, x1: r1(w.x1), y1: r1(w.y1), x2: r1(w.x2), y2: r1(w.y2) });
    }
    await b.commit();
  }
  return ids;
}

export function updateWall(cid: string, sid: string, id: string, patch: Partial<WallDoc>) {
  return updateDoc(doc(wallsCol(cid, sid), id), patch);
}

/** Ouvrir / fermer une porte (seul champ modifiable par un joueur). */
export function setDoorOpen(cid: string, sid: string, id: string, open: boolean) {
  return updateDoc(doc(wallsCol(cid, sid), id), { open });
}

export async function deleteWalls(cid: string, sid: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) b.delete(doc(wallsCol(cid, sid), id));
    await b.commit();
  }
}

export async function addLight(cid: string, sid: string, l: LightDoc): Promise<string> {
  const ref = doc(lightsCol(cid, sid));
  await setDoc(ref, { ...l, x: r1(l.x), y: r1(l.y) });
  return ref.id;
}

export function updateLight(cid: string, sid: string, id: string, patch: Partial<LightDoc>) {
  return updateDoc(doc(lightsCol(cid, sid), id), patch);
}

export function deleteLight(cid: string, sid: string, id: string) {
  return deleteDoc(doc(lightsCol(cid, sid), id));
}

/** Copie murs et lumieres d'une scene a une autre (duplication). */
export async function copyVision(cid: string, from: string, to: string) {
  for (const col of [wallsCol, lightsCol]) {
    const snap = await getDocs(col(cid, from));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = writeBatch(db);
      for (const d of snap.docs.slice(i, i + 400)) b.set(doc(col(cid, to)), d.data());
      await b.commit();
    }
  }
}

/** Suppression d'une scene : murs et lumieres. */
export async function purgeVision(cid: string, sid: string) {
  for (const col of [wallsCol, lightsCol]) {
    const snap = await getDocs(col(cid, sid));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = writeBatch(db);
      for (const d of snap.docs.slice(i, i + 400)) b.delete(d.ref);
      await b.commit();
    }
  }
}
