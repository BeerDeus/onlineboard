import type { AssetFolder, WithId } from '@onlineboard/shared';

export type Folder = WithId<AssetFolder>;

export function childrenOf(folders: Folder[], parentId: string | null): Folder[] {
  return folders.filter((f) => f.parentId === parentId);
}

/** Chemin racine -> dossier (pour fil d'Ariane). Protege contre les cycles. */
export function pathTo(folders: Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: Folder[] = [];
  const seen = new Set<string>();
  let cur = id ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/** Liste a plat, indentee, pour les <select>. */
export function flattenTree(
  folders: Folder[],
  parentId: string | null = null,
  depth = 0,
): Array<{ folder: Folder; depth: number }> {
  return childrenOf(folders, parentId).flatMap((f) => [
    { folder: f, depth },
    ...flattenTree(folders, f.id, depth + 1),
  ]);
}

/** Vrai si `id` est `ancestorId` ou l'un de ses descendants. */
export function isWithin(folders: Folder[], id: string | null, ancestorId: string): boolean {
  return pathTo(folders, id).some((f) => f.id === ancestorId);
}
