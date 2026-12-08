/**
 * Import / export de campagne : format de l'archive et transformations pures.
 *
 * L'archive est un JSON qui conserve les identifiants des documents (les liens
 * entre scènes, fiches, nœuds de scénario… restent valides). Les dates Firestore
 * y sont codées `{ "$ts": millisecondes }`. Les fichiers ne sont pas embarqués :
 * le manifeste `files` liste leurs URL de téléchargement, recopiées à l'import.
 */

export const ARCHIVE_FORMAT = 'onlineboard-campaign';
export const ARCHIVE_VERSION = 1;
/** Valeur sentinelle remplacée par l'heure serveur à l'écriture. */
export const NOW = '$now';

/** Collections exportées (chemins relatifs à la campagne ; `*` = un document parent). */
export const ARCHIVE_COLLECTIONS = [
  'system',
  'assetFolders',
  'assets',
  'scenes',
  'scenes/*/tokens',
  'scenes/*/walls',
  'scenes/*/lights',
  'scenes/*/regions',
  'scenes/*/drawings',
  'actors',
  'actors/*/private',
  'items',
  'journal',
  'journal/*/private',
  'rollTables',
  'decks',
  'macros',
  'scenario',
  'triggers',
  'scripts',
  'playlists',
] as const;
export type ArchiveCollection = (typeof ARCHIVE_COLLECTIONS)[number];

export interface ArchiveCampaign {
  name: string;
  description: string;
  coverUrl: string | null;
  maxPlayers: number;
  template: string;
}

export interface ArchiveFile {
  /** Chemin relatif à la campagne : `assets/{id}/{fichier}` ou `portraits/{uid}/{fichier}`. */
  path: string;
  url: string;
}

export interface ArchiveDoc {
  /** Chemin complet relatif à la campagne, ex. `scenes/abc/tokens/def`. */
  path: string;
  data: Record<string, unknown>;
}

export interface CampaignArchive {
  format: typeof ARCHIVE_FORMAT;
  version: number;
  exportedAt: number;
  source: { campaignId: string };
  campaign: ArchiveCampaign;
  docs: ArchiveDoc[];
  files: ArchiveFile[];
}

export interface ArchiveStats {
  scenes: number;
  tokens: number;
  actors: number;
  journal: number;
  assets: number;
  files: number;
}

/** Collection d'un chemin de document (`scenes/a/tokens/b` → `scenes/*\/tokens`). */
export function collectionOf(path: string): string {
  const parts = path.split('/');
  return parts
    .slice(0, -1)
    .map((p, i) => (i % 2 === 1 ? '*' : p))
    .join('/');
}

/** Profondeur d'un chemin de document : les parents s'écrivent avant leurs enfants. */
export function docDepth(path: string): number {
  return path.split('/').length / 2;
}

export function archiveStats(a: CampaignArchive): ArchiveStats {
  const count = (c: string) => a.docs.filter((d) => collectionOf(d.path) === c).length;
  return {
    scenes: count('scenes'),
    tokens: count('scenes/*/tokens'),
    actors: count('actors'),
    journal: count('journal'),
    assets: count('assets'),
    files: a.files.length,
  };
}

/** Vérifie la forme générale d'une archive lue depuis un fichier. */
export function parseArchive(raw: unknown): CampaignArchive {
  const a = raw as Partial<CampaignArchive> | null;
  if (!a || typeof a !== 'object' || a.format !== ARCHIVE_FORMAT) {
    throw new Error('Ce fichier n’est pas une archive de campagne OnlineBoard.');
  }
  if (typeof a.version !== 'number' || a.version > ARCHIVE_VERSION) {
    throw new Error('Archive créée par une version plus récente de l’application.');
  }
  const c = a.campaign as Partial<ArchiveCampaign> | undefined;
  if (!c || typeof c.name !== 'string' || !Array.isArray(a.docs) || !Array.isArray(a.files)) {
    throw new Error('Archive incomplète ou endommagée.');
  }
  const known = new Set<string>(ARCHIVE_COLLECTIONS);
  for (const d of a.docs) {
    if (!d || typeof d.path !== 'string' || typeof d.data !== 'object' || d.data === null) {
      throw new Error('Archive endommagée : document illisible.');
    }
    const parts = d.path.split('/');
    if (parts.length % 2 !== 0 || parts.some((p) => !p || p === '.' || p === '..')) {
      throw new Error(`Archive endommagée : chemin invalide « ${d.path} ».`);
    }
    if (!known.has(collectionOf(d.path))) throw new Error(`Collection inconnue « ${d.path} ».`);
  }
  for (const f of a.files) {
    if (!f || typeof f.path !== 'string' || typeof f.url !== 'string' || !isCampaignFilePath(f.path)) {
      throw new Error('Archive endommagée : fichier invalide.');
    }
  }
  return {
    format: ARCHIVE_FORMAT,
    version: a.version,
    exportedAt: Number(a.exportedAt) || 0,
    source: { campaignId: String(a.source?.campaignId ?? '') },
    campaign: {
      name: c.name.slice(0, 80) || 'Campagne importée',
      description: String(c.description ?? '').slice(0, 2000),
      coverUrl: typeof c.coverUrl === 'string' ? c.coverUrl : null,
      maxPlayers: Math.min(50, Math.max(1, Math.round(Number(c.maxPlayers) || 5))),
      template: String(c.template ?? 'blank'),
    },
    docs: a.docs,
    files: a.files,
  };
}

const FILE_PATH = /^(assets\/[A-Za-z0-9_-]{1,40}|portraits\/[A-Za-z0-9_-]{1,128})\/[^/]{1,300}$/;
export function isCampaignFilePath(path: string): boolean {
  return FILE_PATH.test(path);
}

/**
 * Chemin Storage d'une URL de téléchargement Firebase
 * (`…/o/campaigns%2Fcid%2Fassets%2F…?alt=media&token=…`), ou null.
 */
export function storagePathOfUrl(url: string): string | null {
  const m = /^https?:\/\/[^/]+\/v0\/b\/[^/]+\/o\/([^?#]+)/.exec(url);
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

const URL_IN_TEXT = /https?:\/\/[^\s"'<>()]+\/v0\/b\/[^/\s"'<>()]+\/o\/[^\s"'<>()]+/g;

/** Toutes les URL Storage citées dans une valeur (champs, ou texte riche du journal). */
export function collectStorageUrls(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    for (const m of value.matchAll(URL_IN_TEXT)) out.add(m[0]);
  } else if (Array.isArray(value)) {
    for (const v of value) collectStorageUrls(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectStorageUrls(v, out);
  }
  return out;
}

/**
 * Manifeste des fichiers de la campagne `cid` cités par l'archive :
 * chemin relatif → URL. Les fichiers d'autres campagnes ou externes sont ignorés
 * (ils restent référencés tels quels).
 */
export function fileManifest(cid: string, values: unknown[]): ArchiveFile[] {
  const urls = new Set<string>();
  for (const v of values) collectStorageUrls(v, urls);
  const prefix = `campaigns/${cid}/`;
  const byPath = new Map<string, string>();
  for (const url of urls) {
    const path = storagePathOfUrl(url);
    if (!path?.startsWith(prefix)) continue;
    const rel = path.slice(prefix.length);
    if (isCampaignFilePath(rel) && !byPath.has(rel)) byPath.set(rel, url);
  }
  return [...byPath].map(([path, url]) => ({ path, url })).sort((a, b) => a.path.localeCompare(b.path));
}

/** Chemin de destination d'un fichier : les portraits passent au nom de l'importateur. */
export function importedFilePath(rel: string, uid: string): string {
  const parts = rel.split('/');
  if (parts[0] === 'portraits') return `portraits/${uid}/${parts.slice(2).join('/')}`;
  return rel;
}

/** Remplace chaque occurrence des clés de `map` dans toutes les chaînes de `value`. */
export function replaceStrings<T>(value: T, map: Map<string, string>): T {
  if (map.size === 0) return value;
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  const fix = (s: string) => {
    let r = s;
    for (const k of keys) if (r.includes(k)) r = r.split(k).join(map.get(k) as string);
    return r;
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return fix(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return walk(value) as T;
}

const TS_FIELDS = new Set(['createdAt', 'updatedAt']);
const AUTHOR_FIELDS = new Set(['createdBy', 'uploadedBy', 'authorId', 'ownerId']);

/**
 * Prépare un document pour l'écrire dans une nouvelle campagne dont `uid` est le MJ :
 * dates de création/modification → heure serveur, auteur → importateur, accès des
 * anciens membres retirés (seul « tous » `*` est conservé), paquets remélangés.
 * Renvoie null pour un document à ignorer.
 */
export function prepareImportedDoc(
  path: string,
  data: Record<string, unknown>,
  uid: string,
): Record<string, unknown> | null {
  const col = collectionOf(path);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (TS_FIELDS.has(k)) out[k] = NOW;
    else if (AUTHOR_FIELDS.has(k)) out[k] = uid;
    else if (k === 'ownerIds') out[k] = [];
    else if (k === 'readers' && Array.isArray(v)) out[k] = v.includes('*') ? ['*'] : [];
    else out[k] = v;
  }
  if (col === 'decks') {
    out.drawn = [];
    out.discard = [];
  }
  return out;
}

/** Ordre d'écriture : parents d'abord. */
export function sortForImport(docs: ArchiveDoc[]): ArchiveDoc[] {
  return [...docs].sort((a, b) => docDepth(a.path) - docDepth(b.path));
}

/** Découpe en lots de taille `size` (écritures groupées Firestore). */
export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Nom de fichier sûr pour l'export. */
export function archiveFileName(name: string, date = new Date()): string {
  const slug =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'campagne';
  return `${slug}-${date.toISOString().slice(0, 10)}.onlineboard.json`;
}
