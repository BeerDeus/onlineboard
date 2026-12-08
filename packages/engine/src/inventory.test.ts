import { describe, expect, it } from 'vitest';
import {
  addItem,
  type CatalogItem,
  changeQty,
  fromCatalog,
  type InventoryItem,
  moveItem,
  normalizeInventory,
  removeItem,
  splitStack,
  totalWeight,
  updateItem,
} from './inventory';

const potion: CatalogItem = {
  name: 'Potion de soins',
  category: 'Consommable',
  description: 'Rend [[2d4+2]] PV.',
  imageUrl: null,
  weight: 0.5,
  value: '50 po',
  roll: '2d4+2',
  tags: [],
};
const sword: CatalogItem = {
  ...potion,
  name: 'Épée longue',
  category: 'Arme',
  weight: 1.5,
  roll: '1d8+@for.mod',
};

describe('inventaire', () => {
  it('empile les objets identiques du catalogue', () => {
    let inv: InventoryItem[] = [];
    inv = addItem(inv, fromCatalog('pot', potion, 'a'));
    inv = addItem(inv, fromCatalog('pot', potion, 'b', 2));
    inv = addItem(inv, fromCatalog('sw', sword, 'c'));
    expect(inv.map((x) => [x.id, x.qty])).toEqual([
      ['a', 3],
      ['c', 1],
    ]);
  });
  it('n’empile pas sur un objet equipe ni un objet libre', () => {
    let inv = [{ ...fromCatalog('sw', sword, 'a'), equipped: true }];
    inv = addItem(inv, fromCatalog('sw', sword, 'b'));
    expect(inv).toHaveLength(2);
    inv = addItem(inv, { ...fromCatalog('x', sword, 'c'), itemId: null });
    inv = addItem(inv, { ...fromCatalog('x', sword, 'd'), itemId: null });
    expect(inv).toHaveLength(4);
  });
  it('quantites bornees, suppression a zero', () => {
    let inv = [fromCatalog('pot', potion, 'a', 2)];
    inv = changeQty(inv, 'a', -1);
    expect(inv[0]?.qty).toBe(1);
    inv = changeQty(inv, 'a', -5);
    expect(inv).toEqual([]);
    expect(changeQty([fromCatalog('pot', potion, 'a')], 'a', 1e9)[0]?.qty).toBe(9999);
  });
  it('edition, suppression, deplacement, separation', () => {
    const inv = [
      fromCatalog('a', potion, 'a', 4),
      fromCatalog('b', sword, 'b'),
      fromCatalog('c', sword, 'c'),
    ];
    expect(updateItem(inv, 'b', { equipped: true, name: 'x'.repeat(100) })[1]).toMatchObject({
      equipped: true,
      name: 'x'.repeat(80),
    });
    expect(removeItem(inv, 'b').map((x) => x.id)).toEqual(['a', 'c']);
    expect(moveItem(inv, 'c', 0).map((x) => x.id)).toEqual(['c', 'a', 'b']);
    expect(moveItem(inv, 'a', 99).map((x) => x.id)).toEqual(['b', 'c', 'a']);
    const split = splitStack(inv, 'a', 1, 'n');
    expect(split.map((x) => [x.id, x.qty])).toEqual([
      ['a', 3],
      ['n', 1],
      ['b', 1],
      ['c', 1],
    ]);
    expect(splitStack(inv, 'a', 4, 'n')).toHaveLength(3);
  });
  it('poids total', () => {
    expect(totalWeight([fromCatalog('a', potion, 'a', 3), fromCatalog('b', sword, 'b')])).toBe(3);
  });
  it('normalisation tolerante', () => {
    expect(normalizeInventory(null)).toEqual([]);
    expect(normalizeInventory([{ id: 'x', qty: -3, roll: ' ' }, { nope: 1 }])).toEqual([
      {
        id: 'x',
        itemId: null,
        name: 'Objet',
        category: '',
        qty: 0,
        weight: 0,
        equipped: false,
        description: '',
        roll: null,
        imageUrl: null,
      },
    ]);
  });
  it('inventaire plein', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...fromCatalog(`i${i}`, potion, `i${i}`) }));
    expect(() => addItem(many, fromCatalog('z', sword, 'z'))).toThrow(/plein/);
  });
});
