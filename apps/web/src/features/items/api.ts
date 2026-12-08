import type { CatalogItem, InventoryItem } from '@onlineboard/engine';
import type { Item, WithId } from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

const col = (cid: string) => collection(db, 'campaigns', cid, 'items');

export function subscribeItems(cid: string, cb: (l: WithId<Item>[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    col(cid),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data({ serverTimestamps: 'estimate' }) as Item),
      }));
      list.sort((a, b) => a.category.localeCompare(b.category, 'fr') || a.name.localeCompare(b.name, 'fr'));
      cb(list);
    },
    onError,
  );
}

export type ItemInput = CatalogItem;

function clean(i: ItemInput) {
  return {
    name: i.name.trim().slice(0, 80) || 'Objet',
    category: i.category.trim().slice(0, 40),
    description: i.description.slice(0, 4000),
    imageUrl: i.imageUrl,
    weight: Number.isFinite(i.weight) ? Math.max(0, i.weight) : 0,
    value: i.value.trim().slice(0, 40),
    roll: i.roll?.trim() ? i.roll.trim().slice(0, 200) : null,
    tags: [...new Set(i.tags.map((t) => t.trim()).filter(Boolean))].slice(0, 12),
  };
}

export async function createItem(cid: string, input: ItemInput) {
  const r = await addDoc(col(cid), {
    ...clean(input),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return r.id;
}

export function updateItem(cid: string, id: string, input: ItemInput) {
  return updateDoc(doc(col(cid), id), { ...clean(input), updatedAt: serverTimestamp() });
}

export function deleteItem(cid: string, id: string) {
  return deleteDoc(doc(col(cid), id));
}

export async function purgeItems(cid: string) {
  const snap = await getDocs(col(cid));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = writeBatch(db);
    for (const d of snap.docs.slice(i, i + 400)) b.delete(d.ref);
    await b.commit();
  }
}

/** Ecrit l'inventaire complet d'une fiche. */
export function saveInventory(cid: string, aid: string, inventory: InventoryItem[]) {
  return updateDoc(doc(db, 'campaigns', cid, 'actors', aid), {
    inventory: JSON.parse(JSON.stringify(inventory)),
    updatedAt: serverTimestamp(),
  });
}

export const ITEM_DRAG_TYPE = 'application/x-onlineboard-item';
