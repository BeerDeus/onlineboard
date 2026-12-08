import type { Asset, AssetFolder, AssetKind, WithId } from '@onlineboard/shared';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  type UploadTask,
  uploadBytes,
  uploadBytesResumable,
} from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
import { processFile } from './processing';

const assetsCol = (cid: string) => collection(db, 'campaigns', cid, 'assets');
const foldersCol = (cid: string) => collection(db, 'campaigns', cid, 'assetFolders');

/** Nom de fichier sur pour Storage (le nom affiche reste libre). */
function safeName(base: string, ext: string): string {
  const stem = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${stem || 'fichier'}.${ext}`;
}

// ---------- Lecture ----------

export function subscribeAssets(
  cid: string,
  onData: (list: WithId<Asset>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    assetsCol(cid),
    (snap) =>
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Asset) }))),
    onError,
  );
}

export function subscribeFolders(
  cid: string,
  onData: (list: WithId<AssetFolder>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    foldersCol(cid),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data({ serverTimestamps: 'estimate' }) as AssetFolder),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      onData(list);
    },
    onError,
  );
}

// ---------- Upload ----------

export interface UploadParams {
  cid: string;
  uid: string;
  file: File;
  kind: AssetKind;
  mime: string;
  ext: string;
  folderId: string | null;
  onPhase: (phase: 'processing' | 'uploading' | 'finalizing') => void;
  onProgress: (fraction: number) => void;
  /** Recoit la tache d'upload pour permettre l'annulation. */
  onTask: (task: UploadTask) => void;
}

export async function uploadAsset(p: UploadParams): Promise<string> {
  p.onPhase('processing');
  const processed = await processFile(p.file, p.kind, p.mime, p.ext);
  const ref = doc(assetsCol(p.cid));
  const base = `campaigns/${p.cid}/assets/${ref.id}`;
  const storagePath = `${base}/${safeName(p.file.name, processed.ext)}`;
  const cacheControl = 'public, max-age=31536000, immutable';

  p.onPhase('uploading');
  const task = uploadBytesResumable(storageRef(storage, storagePath), processed.blob, {
    contentType: processed.mime,
    cacheControl,
    customMetadata: { originalName: p.file.name.slice(0, 200) },
  });
  p.onTask(task);
  task.on('state_changed', (s) => p.onProgress(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0));
  await task;

  p.onPhase('finalizing');
  let thumbPath: string | null = null;
  let thumbUrl: string | null = null;
  try {
    if (processed.thumb) {
      thumbPath = `${base}/thumb.webp`;
      const t = await uploadBytes(storageRef(storage, thumbPath), processed.thumb, {
        contentType: 'image/webp',
        cacheControl,
      });
      thumbUrl = await getDownloadURL(t.ref);
    }
    const url = await getDownloadURL(task.snapshot.ref);
    await setDoc(ref, {
      name: p.file.name.slice(0, 200),
      kind: p.kind,
      mime: processed.mime,
      size: processed.blob.size,
      storagePath,
      url,
      thumbPath,
      thumbUrl,
      width: processed.width,
      height: processed.height,
      duration: processed.duration,
      folderId: p.folderId,
      tags: [],
      uploadedBy: p.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    // Pas de fichier orphelin si l'enregistrement echoue.
    await Promise.allSettled([
      deleteObject(storageRef(storage, storagePath)),
      thumbPath ? deleteObject(storageRef(storage, thumbPath)) : Promise.resolve(),
    ]);
    throw e;
  }
  return ref.id;
}

// ---------- Edition ----------

export function updateAsset(
  cid: string,
  id: string,
  patch: Partial<Pick<Asset, 'name' | 'folderId' | 'tags'>>,
): Promise<void> {
  return updateDoc(doc(assetsCol(cid), id), { ...patch, updatedAt: serverTimestamp() });
}

/** Remplace la vignette d'un asset (ex. vignette 3D regeneree). */
export async function setAssetThumbnail(cid: string, asset: WithId<Asset>, blob: Blob): Promise<void> {
  const thumbPath = `campaigns/${cid}/assets/${asset.id}/thumb.webp`;
  const t = await uploadBytes(storageRef(storage, thumbPath), blob, {
    contentType: 'image/webp',
    cacheControl: 'no-cache',
  });
  const thumbUrl = await getDownloadURL(t.ref);
  await updateDoc(doc(assetsCol(cid), asset.id), { thumbPath, thumbUrl, updatedAt: serverTimestamp() });
}

export async function moveAssets(cid: string, ids: string[], folderId: string | null): Promise<void> {
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) {
      batch.update(doc(assetsCol(cid), id), { folderId, updatedAt: serverTimestamp() });
    }
    await batch.commit();
  }
}

async function deleteStorageQuietly(path: string | null): Promise<void> {
  if (!path) return;
  try {
    await deleteObject(storageRef(storage, path));
  } catch (e) {
    if ((e as { code?: string }).code !== 'storage/object-not-found') throw e;
  }
}

export async function deleteAssets(cid: string, assets: Array<WithId<Asset>>): Promise<void> {
  await Promise.all(
    assets.map(async (a) => {
      await Promise.all([deleteStorageQuietly(a.storagePath), deleteStorageQuietly(a.thumbPath)]);
    }),
  );
  for (let i = 0; i < assets.length; i += 400) {
    const batch = writeBatch(db);
    for (const a of assets.slice(i, i + 400)) batch.delete(doc(assetsCol(cid), a.id));
    await batch.commit();
  }
}

// ---------- Dossiers ----------

export async function createFolder(cid: string, name: string, parentId: string | null): Promise<string> {
  const ref = doc(foldersCol(cid));
  await setDoc(ref, { name: name.trim().slice(0, 80), parentId, createdAt: serverTimestamp() });
  return ref.id;
}

export function renameFolder(cid: string, id: string, name: string): Promise<void> {
  return updateDoc(doc(foldersCol(cid), id), { name: name.trim().slice(0, 80) });
}

/** Supprime un dossier : son contenu (assets + sous-dossiers) remonte au parent. */
export async function deleteFolder(
  cid: string,
  folder: WithId<AssetFolder>,
  assets: WithId<Asset>[],
  folders: WithId<AssetFolder>[],
): Promise<void> {
  const batch = writeBatch(db);
  for (const a of assets.filter((x) => x.folderId === folder.id)) {
    batch.update(doc(assetsCol(cid), a.id), { folderId: folder.parentId, updatedAt: serverTimestamp() });
  }
  for (const f of folders.filter((x) => x.parentId === folder.id)) {
    batch.update(doc(foldersCol(cid), f.id), { parentId: folder.parentId });
  }
  batch.delete(doc(foldersCol(cid), folder.id));
  await batch.commit();
}

// ---------- Nettoyage (suppression de campagne) ----------

/** Supprime tous les fichiers Storage et documents de la bibliotheque. */
export async function purgeLibrary(cid: string): Promise<void> {
  const [assets, folders] = await Promise.all([getDocs(assetsCol(cid)), getDocs(foldersCol(cid))]);
  await deleteAssets(
    cid,
    assets.docs.map((d) => ({ id: d.id, ...(d.data() as Asset) })),
  );
  for (let i = 0; i < folders.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of folders.docs.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
}
