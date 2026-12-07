import { describe, expect, it } from 'vitest';
import { cellDistance, formatDistance, type GridGeometry, hexToPixel, pixelToHex, snapToGrid } from './grid';

const sq: GridGeometry = { type: 'square', size: 50, offsetX: 0, offsetY: 0 };

describe('grille carree', () => {
  it('aligne au centre de case pour une taille impaire', () => {
    expect(snapToGrid(sq, { x: 60, y: 99 })).toEqual({ x: 75, y: 75 });
    expect(snapToGrid(sq, { x: 60, y: 99 }, 3)).toEqual({ x: 75, y: 75 });
  });
  it('aligne aux intersections pour une taille paire', () => {
    expect(snapToGrid(sq, { x: 60, y: 99 }, 2)).toEqual({ x: 50, y: 100 });
  });
  it('respecte le decalage', () => {
    expect(snapToGrid({ ...sq, offsetX: 10, offsetY: -5 }, { x: 12, y: 0 })).toEqual({ x: 35, y: 20 });
  });
  it('distance 1-1-1', () => {
    expect(cellDistance(sq, { x: 25, y: 25 }, { x: 175, y: 75 })).toBe(3);
    expect(cellDistance(sq, { x: 25, y: 25 }, { x: 25, y: 25 })).toBe(0);
  });
});

describe('grille hexagonale', () => {
  for (const type of ['hex-pointy', 'hex-flat'] as const) {
    const g: GridGeometry = { type, size: 60, offsetX: 7, offsetY: 3 };
    it(`${type} : aller-retour axial <-> pixel`, () => {
      for (const h of [
        { q: 0, r: 0 },
        { q: 3, r: -2 },
        { q: -4, r: 5 },
      ]) {
        expect(pixelToHex(g, hexToPixel(g, h))).toEqual(h);
      }
    });
    it(`${type} : voisins a distance 1, centres a 60 px`, () => {
      const a = hexToPixel(g, { q: 0, r: 0 });
      const b = hexToPixel(g, { q: 1, r: 0 });
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(60);
      expect(cellDistance(g, a, b)).toBe(1);
      expect(cellDistance(g, a, hexToPixel(g, { q: 2, r: -4 }))).toBe(4);
    });
    it(`${type} : snap vers le centre le plus proche`, () => {
      const c = hexToPixel(g, { q: 2, r: 1 });
      expect(snapToGrid(g, { x: c.x + 8, y: c.y - 6 })).toEqual(c);
    });
  }
});

describe('formatDistance', () => {
  it('formate en unites', () => {
    expect(formatDistance(4, 1.5, 'm')).toBe('6 m · 4 cases');
    expect(formatDistance(1, 5, 'case')).toBe('1 case');
  });
});
