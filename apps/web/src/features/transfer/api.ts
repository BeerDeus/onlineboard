import {
  ARCHIVE_COLLECTIONS,
  ARCHIVE_FORMAT,
  ARCHIVE_VERSION,
  type ArchiveDoc,
  type ArchiveStats,
  archiveFileName,
  archiveStats,
  type CampaignArchive,
  chunk,
  fileManifest,
  importedFilePath,
  NOW,
  parseArchive,
  prepareImportedDoc,
  replaceStrings,
  sortForImport,
} from '@onlineboard/engine';
import { type Campaign, SYSTEM_TEMPLATES, type SystemTemplate, type WithId } from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, listAll, ref as storageRef, uploadBytes } from 'firebase/storage';
import type { SessionUser } from '@/features/auth/store';
import { createCampaign, updateCampaign } from '@/features/campaigns/api';
import { db, storage } from '@/lib/firebase';

export type Progress = (label: string, done: number, total: number) => void;

// ---------- Codage des valeurs Firestore ----------

function encode(v: unknown): unknown {
  if (v instanceof Timestamp) return { $ts: v.toMillis() };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}

function decode(v: unknown): unknown {
  if (v === NOW) return serverTimestamp();
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Object.keys(o).length === 1 && typeof o.$ts === 'number') return Timestamp.fromMillis(o.$ts);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

// ---------- Export ----------

// Lit tous les documents d’une collection (`scenes/*/tokens` : sous les scènes déjà lues).
async function readPattern(
  cid: string,
  pattern: string,
  known: Map<string, string[]>,
): Promise<ArchiveDoc[]> {
  const parts = pattern.split('/');
  const name = parts[parts.length - 1] as string;
  const parents = parts.length === 1 ? [''] : (known.get(parts.slice(0, -2).join('/')) ?? []);
  const out: ArchiveDoc[] = [];
  for (const parent of parents) {
    const base = parent ? `${parent}/${name}` : name;
    const snap = await getDocs(collection(db, 'campaigns', cid, ...base.split('/'))).catch((e) => {
      console.warn(`[export] lecture de ${base} impossible`, e);
      throw e;
    });
    for (const d of snap.docs) {
      out.push({ path: `${base}/${d.id}`, data: encode(d.data()) as Record<string, unknown> });
    }
  }
  known.set(
    pattern,
    out.map((d) => d.path),
  );
  return out;
}

/** Archive complète de la campagne (sans membres, invitations, chat, combat ni état de partie). */
export async function exportCampaign(
  campaign: WithId<Campaign>,
  uid: string,
  onProgress?: Progress,
): Promise<CampaignArchive> {
  const known = new Map<string, string[]>();
  const docs: ArchiveDoc[] = [];
  let i = 0;
  for (const pattern of ARCHIVE_COLLECTIONS) {
    onProgress?.('Lecture des données', i++, ARCHIVE_COLLECTIONS.length);
    const list = await readPattern(campaign.id, pattern, known);
    // Macros : seulement celles de la personne qui exporte (les autres sont personnelles)
    docs.push(...(pattern === 'macros' ? list.filter((d) => d.data.ownerId === uid) : list));
  }
  const meta = {
    name: campaign.name,
    description: campaign.description,
    coverUrl: campaign.coverUrl ?? null,
    maxPlayers: campaign.maxPlayers,
    template: campaign.system.template,
  };
  return {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    exportedAt: Date.now(),
    source: { campaignId: campaign.id },
    campaign: meta,
    docs,
    files: fileManifest(campaign.id, [meta, ...docs.map((d) => d.data)]),
  };
}

export function downloadArchive(archive: CampaignArchive): void {
  const blob = new Blob([JSON.stringify(archive)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = archiveFileName(archive.campaign.name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function readArchiveFile(file: File): Promise<CampaignArchive> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('Fichier illisible : ce n’est pas du JSON.');
  }
  return parseArchive(raw);
}

// ---------- Copie de fichiers ----------

/** Exécute `fn` sur chaque élément, `n` à la fois. */
async function pool<T>(items: T[], n: number, fn: (item: T, index: number) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/** Télécharge `url` et la redépose à `path` ; renvoie la nouvelle URL. */
async function copyFile(url: string, path: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const contentType =
    res.headers.get('content-type')?.split(';')[0] || blob.type || 'application/octet-stream';
  const snap = await uploadBytes(storageRef(storage, path), blob, { contentType });
  return getDownloadURL(snap.ref);
}

// ---------- Import ----------

export interface ImportResult {
  cid: string;
  stats: ArchiveStats;
  /** Fichiers non recopiés : ils restent lus depuis leur emplacement d'origine. */
  missingFiles: number;
}

export async function importArchive(
  archive: CampaignArchive,
  user: SessionUser,
  options: { name?: string; onProgress?: Progress } = {},
): Promise<ImportResult> {
  const { onProgress } = options;
  const template = (
    archive.campaign.template in SYSTEM_TEMPLATES ? archive.campaign.template : 'blank'
  ) as SystemTemplate;
  onProgress?.('Création de la campagne', 0, 1);
  const cid = await createCampaign(user, {
    name: (options.name ?? archive.campaign.name).slice(0, 80),
    description: archive.campaign.description,
    maxPlayers: archive.campaign.maxPlayers,
    template,
  });

  // 1. Fichiers : recopiés dans la nouvelle campagne
  const urlMap = new Map<string, string>();
  let missingFiles = 0;
  let copied = 0;
  await pool(archive.files, 4, async (f) => {
    try {
      const target = `campaigns/${cid}/${importedFilePath(f.path, user.uid)}`;
      urlMap.set(f.url, await copyFile(f.url, target));
    } catch (e) {
      missingFiles++;
      console.warn('[import] fichier non recopié', f.path, e);
    }
    onProgress?.('Copie des fichiers', ++copied, archive.files.length);
  });
  if (archive.source.campaignId) {
    urlMap.set(`campaigns/${archive.source.campaignId}/`, `campaigns/${cid}/`);
  }

  // 2. Documents : parents d'abord, par lots
  const prepared = sortForImport(archive.docs).flatMap((d) => {
    const data = prepareImportedDoc(d.path, d.data, user.uid);
    return data ? [{ path: d.path, data: replaceStrings(data, urlMap) }] : [];
  });
  let written = 0;
  for (const part of chunk(prepared, 100)) {
    const batch = writeBatch(db);
    for (const d of part) {
      batch.set(doc(db, 'campaigns', cid, ...d.path.split('/')), decode(d.data) as Record<string, unknown>);
    }
    await batch.commit();
    written += part.length;
    onProgress?.('Écriture des données', written, prepared.length);
  }

  // 3. Couverture
  const cover = archive.campaign.coverUrl ? replaceStrings(archive.campaign.coverUrl, urlMap) : null;
  if (cover) await updateCampaign(cid, { coverUrl: cover });

  return { cid, stats: archiveStats(archive), missingFiles };
}

export async function duplicateCampaign(
  campaign: WithId<Campaign>,
  user: SessionUser,
  onProgress?: Progress,
): Promise<ImportResult> {
  const archive = await exportCampaign(campaign, user.uid, onProgress);
  return importArchive(archive, user, { name: `${campaign.name.slice(0, 72)} (copie)`, onProgress });
}

// ---------- Modèles communautaires ----------

export interface CampaignTemplate {
  name: string;
  description: string;
  system: SystemTemplate;
  coverUrl: string | null;
  authorId: string;
  authorName: string;
  archivePath: string;
  archiveUrl: string;
  size: number;
  stats: ArchiveStats;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

const templatesCol = () => collection(db, 'templates');

export function subscribeTemplates(
  onData: (list: WithId<CampaignTemplate>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    query(templatesCol(), orderBy('updatedAt', 'desc'), limit(100)),
    (snap) =>
      onData(
        snap.docs.map(
          (d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as WithId<CampaignTemplate>,
        ),
      ),
    onError,
  );
}

/**
 * Publie la campagne comme modèle : les fichiers sont recopiés à côté de l'archive,
 * pour que le modèle survive à la campagne d'origine.
 */
export async function publishTemplate(
  campaign: WithId<Campaign>,
  user: SessionUser,
  input: { name: string; description: string },
  onProgress?: Progress,
): Promise<string> {
  const archive = await exportCampaign(campaign, user.uid, onProgress);
  const tid = doc(templatesCol()).id;
  const base = `templates/${user.uid}/${tid}`;
  const urlMap = new Map<string, string>();
  let copied = 0;
  await pool(archive.files, 4, async (f) => {
    try {
      urlMap.set(f.url, await copyFile(f.url, `${base}/files/${f.path}`));
    } catch (e) {
      console.warn('[modèle] fichier non recopié', f.path, e);
    }
    onProgress?.('Copie des fichiers', ++copied, archive.files.length);
  });
  const published: CampaignArchive = {
    ...replaceStrings({ ...archive, files: [] }, urlMap),
    files: archive.files.map((f) => ({ path: f.path, url: urlMap.get(f.url) ?? f.url })),
    campaign: {
      ...replaceStrings(archive.campaign, urlMap),
      name: input.name,
      description: input.description,
    },
  };
  onProgress?.('Publication', 0, 1);
  const json = new Blob([JSON.stringify(published)], { type: 'application/json' });
  const snap = await uploadBytes(storageRef(storage, `${base}/campaign.json`), json, {
    contentType: 'application/json',
  });
  const archiveUrl = await getDownloadURL(snap.ref);
  await setDoc(doc(templatesCol(), tid), {
    name: input.name.trim().slice(0, 80),
    description: input.description.trim().slice(0, 2000),
    system: campaign.system.template,
    coverUrl: published.campaign.coverUrl,
    authorId: user.uid,
    authorName: user.displayName.slice(0, 60) || 'Anonyme',
    archivePath: `${base}/campaign.json`,
    archiveUrl,
    size: json.size,
    stats: archiveStats(published),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return tid;
}

export async function loadTemplateArchive(t: CampaignTemplate): Promise<CampaignArchive> {
  const res = await fetch(t.archiveUrl);
  if (!res.ok) throw new Error('Modèle introuvable ou retiré.');
  return parseArchive(await res.json());
}

async function deleteFolder(path: string): Promise<void> {
  const list = await listAll(storageRef(storage, path));
  await Promise.all(list.items.map((i) => deleteObject(i)));
  for (const p of list.prefixes) await deleteFolder(p.fullPath);
}

export async function deleteTemplate(t: WithId<CampaignTemplate>): Promise<void> {
  await deleteFolder(`templates/${t.authorId}/${t.id}`).catch((e) =>
    console.warn('[modèle] fichiers non supprimés', e),
  );
  await deleteDoc(doc(templatesCol(), t.id));
}
