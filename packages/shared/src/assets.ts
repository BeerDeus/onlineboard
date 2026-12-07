import type { TimestampLike } from './models';

export const ASSET_KINDS = ['image', 'video', 'audio', 'model', 'document'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  image: 'Images',
  video: 'Vidéos',
  audio: 'Sons',
  model: 'Modèles 3D',
  document: 'Documents',
};

/** Tailles max par type (octets) — identiques aux regles Storage. */
export const ASSET_MAX_BYTES: Record<AssetKind, number> = {
  image: 25 * 1024 * 1024,
  video: 200 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  model: 150 * 1024 * 1024,
  document: 50 * 1024 * 1024,
};

/** Quota indicatif par campagne (controle cote client). */
export const CAMPAIGN_STORAGE_QUOTA = 5 * 1024 * 1024 * 1024;

const EXT_MIME: Record<string, [AssetKind, string]> = {
  png: ['image', 'image/png'],
  jpg: ['image', 'image/jpeg'],
  jpeg: ['image', 'image/jpeg'],
  webp: ['image', 'image/webp'],
  gif: ['image', 'image/gif'],
  avif: ['image', 'image/avif'],
  svg: ['image', 'image/svg+xml'],
  webm: ['video', 'video/webm'],
  mp4: ['video', 'video/mp4'],
  m4v: ['video', 'video/mp4'],
  mp3: ['audio', 'audio/mpeg'],
  ogg: ['audio', 'audio/ogg'],
  oga: ['audio', 'audio/ogg'],
  wav: ['audio', 'audio/wav'],
  m4a: ['audio', 'audio/mp4'],
  aac: ['audio', 'audio/aac'],
  flac: ['audio', 'audio/flac'],
  glb: ['model', 'model/gltf-binary'],
  gltf: ['model', 'model/gltf+json'],
  obj: ['model', 'model/obj'],
  stl: ['model', 'model/stl'],
  fbx: ['model', 'application/octet-stream'],
  pdf: ['document', 'application/pdf'],
};

export const ACCEPTED_EXTENSIONS = Object.keys(EXT_MIME).map((e) => `.${e}`);

export function fileExtension(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** Determine le type d'asset et un content-type accepte par les regles Storage. */
export function detectAsset(name: string): { kind: AssetKind; mime: string } | null {
  const hit = EXT_MIME[fileExtension(name)];
  return hit ? { kind: hit[0], mime: hit[1] } : null;
}

export interface Asset {
  name: string;
  kind: AssetKind;
  mime: string;
  /** Taille du fichier stocke (apres optimisation eventuelle). */
  size: number;
  storagePath: string;
  url: string;
  thumbPath: string | null;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  /** Duree en secondes (audio/video). */
  duration: number | null;
  folderId: string | null;
  tags: string[];
  uploadedBy: string;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export interface AssetFolder {
  name: string;
  parentId: string | null;
  createdAt: TimestampLike;
}
