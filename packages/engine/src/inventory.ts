/**
 * Inventaire d'un personnage : liste ordonnee d'objets (copies autonomes du
 * catalogue du MJ, pour que les joueurs les lisent sans acceder au catalogue).
 */

export interface InventoryItem {
  id: string;
  /** Objet du catalogue d'origine (null = objet libre). */
  itemId: string | null;
  name: string;
  category: string;
  qty: number;
  /** Poids unitaire. */
  weight: number;
  equipped: boolean;
  description: string;
  /** Jet associe (degats, effet…), peut utiliser les references de la fiche. */
  roll: string | null;
  imageUrl: string | null;
}

export const INVENTORY_LIMITS = { items: 200, qty: 9999, name: 80, description: 4000 } as const;

export interface CatalogItem {
  name: string;
  category: string;
  description: string;
  imageUrl: string | null;
  weight: number;
  value: string;
  roll: string | null;
  tags: string[];
}

const clampQty = (n: number) => Math.max(0, Math.min(INVENTORY_LIMITS.qty, Math.round(n)));

/** Copie d'un objet du catalogue prete a ranger dans un sac. */
export function fromCatalog(itemId: string, item: CatalogItem, id: string, qty = 1): InventoryItem {
  return {
    id,
    itemId,
    name: item.name.slice(0, INVENTORY_LIMITS.name),
    category: item.category,
    qty: clampQty(qty) || 1,
    weight: Number.isFinite(item.weight) ? Math.max(0, item.weight) : 0,
    equipped: false,
    description: item.description.slice(0, INVENTORY_LIMITS.description),
    roll: item.roll,
    imageUrl: item.imageUrl,
  };
}

/** Ajoute un objet ; empile avec un exemplaire identique non equipe du meme objet de catalogue. */
export function addItem(inv: readonly InventoryItem[], item: InventoryItem): InventoryItem[] {
  if (item.itemId) {
    const i = inv.findIndex((x) => x.itemId === item.itemId && !x.equipped && !item.equipped);
    if (i >= 0) {
      return inv.map((x, j) => (j === i ? { ...x, qty: clampQty(x.qty + item.qty) } : x));
    }
  }
  if (inv.length >= INVENTORY_LIMITS.items) throw new Error('Inventaire plein (200 objets).');
  return [...inv, item];
}

/** Modifie la quantite ; a 0, l'objet disparait. */
export function changeQty(inv: readonly InventoryItem[], id: string, delta: number): InventoryItem[] {
  return inv
    .map((x) => (x.id === id ? { ...x, qty: clampQty(x.qty + delta) } : x))
    .filter((x) => x.id !== id || x.qty > 0);
}

export function updateItem(
  inv: readonly InventoryItem[],
  id: string,
  patch: Partial<Omit<InventoryItem, 'id'>>,
): InventoryItem[] {
  return inv.map((x) =>
    x.id === id
      ? {
          ...x,
          ...patch,
          qty: patch.qty === undefined ? x.qty : clampQty(patch.qty),
          name: (patch.name ?? x.name).slice(0, INVENTORY_LIMITS.name),
        }
      : x,
  );
}

export function removeItem(inv: readonly InventoryItem[], id: string): InventoryItem[] {
  return inv.filter((x) => x.id !== id);
}

/** Deplace un objet a une nouvelle position (glisser-deposer). */
export function moveItem(inv: readonly InventoryItem[], id: string, toIndex: number): InventoryItem[] {
  const from = inv.findIndex((x) => x.id === id);
  if (from < 0) return [...inv];
  const list = [...inv];
  const [it] = list.splice(from, 1);
  const to = Math.max(0, Math.min(list.length, toIndex));
  list.splice(to, 0, it!);
  return list;
}

/** Separe une pile : `qty` exemplaires deviennent une nouvelle ligne. */
export function splitStack(
  inv: readonly InventoryItem[],
  id: string,
  qty: number,
  newId: string,
): InventoryItem[] {
  const i = inv.findIndex((x) => x.id === id);
  const src = inv[i];
  if (!src || qty <= 0 || qty >= src.qty) return [...inv];
  const list = [...inv];
  list.splice(i, 1, { ...src, qty: src.qty - qty }, { ...src, id: newId, qty, equipped: false });
  return list;
}

export function totalWeight(inv: readonly InventoryItem[]): number {
  return Math.round(inv.reduce((s, x) => s + x.qty * x.weight, 0) * 100) / 100;
}

/** Lecture tolerante d'un inventaire stocke (donnees anciennes ou partielles). */
export function normalizeInventory(raw: unknown): InventoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof x.id === 'string')
    .slice(0, INVENTORY_LIMITS.items)
    .map((x) => ({
      id: String(x.id),
      itemId: typeof x.itemId === 'string' ? x.itemId : null,
      name: typeof x.name === 'string' ? x.name : 'Objet',
      category: typeof x.category === 'string' ? x.category : '',
      qty: typeof x.qty === 'number' ? clampQty(x.qty) : 1,
      weight: typeof x.weight === 'number' && x.weight >= 0 ? x.weight : 0,
      equipped: x.equipped === true,
      description: typeof x.description === 'string' ? x.description : '',
      roll: typeof x.roll === 'string' && x.roll.trim() ? x.roll : null,
      imageUrl: typeof x.imageUrl === 'string' ? x.imageUrl : null,
    }));
}
