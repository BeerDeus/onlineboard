import { describe, expect, it } from 'vitest';
import {
  blocksMove,
  blocksSight,
  hasLineOfSight,
  movementBlocked,
  nearestWall,
  normalizeSight,
  pointInPolygon,
  segmentIntersection,
  snapWallPoint,
  visibilityPolygon,
  type Wall,
} from './vision';

const wall = (x1: number, y1: number, x2: number, y2: number, extra: Partial<Wall> = {}): Wall => ({
  x1,
  y1,
  x2,
  y2,
  kind: 'wall',
  open: false,
  locked: false,
  ...extra,
});

describe('murs et portes', () => {
  it('bloque selon le type', () => {
    expect(blocksSight({ kind: 'wall', open: false })).toBe(true);
    expect(blocksSight({ kind: 'window', open: false })).toBe(false);
    expect(blocksMove({ kind: 'window', open: false })).toBe(true);
    expect(blocksSight({ kind: 'door', open: true })).toBe(false);
    expect(blocksMove({ kind: 'secret', open: false })).toBe(true);
  });

  it('intersections de segments', () => {
    const r = segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 });
    expect(r?.x).toBeCloseTo(5);
    expect(r?.t).toBeCloseTo(0.5);
    expect(segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 })).toBeNull();
  });

  it('bloque un deplacement a travers un mur, pas une porte ouverte', () => {
    const w = [wall(100, 0, 100, 200)];
    expect(movementBlocked({ x: 50, y: 50 }, { x: 150, y: 50 }, w)).not.toBeNull();
    expect(movementBlocked({ x: 50, y: 50 }, { x: 90, y: 50 }, w)).toBeNull();
    const door = [wall(100, 0, 100, 200, { kind: 'door', open: true })];
    expect(movementBlocked({ x: 50, y: 50 }, { x: 150, y: 50 }, door)).toBeNull();
  });

  it('ligne de vue', () => {
    const w = [wall(100, 0, 100, 200)];
    expect(hasLineOfSight({ x: 50, y: 50 }, { x: 150, y: 50 }, w)).toBe(false);
    expect(hasLineOfSight({ x: 50, y: 50 }, { x: 150, y: 450 }, w)).toBe(true);
    expect(
      hasLineOfSight({ x: 50, y: 50 }, { x: 150, y: 50 }, [wall(100, 0, 100, 200, { kind: 'window' })]),
    ).toBe(true);
  });

  it('selection et alignement', () => {
    const walls = [wall(0, 0, 100, 0), wall(0, 50, 100, 50)];
    expect(nearestWall({ x: 50, y: 45 }, walls, 10)).toBe(1);
    expect(nearestWall({ x: 50, y: 25 }, walls, 10)).toBe(-1);
    const grid = { type: 'square' as const, size: 70, offsetX: 0, offsetY: 0 };
    expect(snapWallPoint(grid, { x: 33, y: 72 })).toEqual({ x: 35, y: 70 });
  });
});

describe('polygone de visibilite', () => {
  const bounds = { width: 400, height: 400 };

  it('sans mur : toute la scene', () => {
    const poly = visibilityPolygon({ x: 200, y: 200 }, [], bounds);
    expect(pointInPolygon({ x: 10, y: 10 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 390, y: 390 }, poly)).toBe(true);
  });

  it('un mur cache ce qui est derriere', () => {
    const walls = [wall(250, 100, 250, 300)];
    const poly = visibilityPolygon({ x: 200, y: 200 }, walls, bounds);
    expect(pointInPolygon({ x: 230, y: 200 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 300, y: 200 }, poly)).toBe(false);
    expect(pointInPolygon({ x: 260, y: 395 }, poly)).toBe(true);
    // Porte ouverte : on voit au travers
    const open = visibilityPolygon({ x: 200, y: 200 }, [{ ...walls[0]!, kind: 'door', open: true }], bounds);
    expect(pointInPolygon({ x: 300, y: 200 }, open)).toBe(true);
  });

  it('portee limitee', () => {
    const poly = visibilityPolygon({ x: 200, y: 200 }, [], bounds, 50);
    expect(pointInPolygon({ x: 240, y: 200 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 260, y: 200 }, poly)).toBe(false);
  });

  it('piece fermee : rien dehors', () => {
    const room = [
      wall(100, 100, 300, 100),
      wall(300, 100, 300, 300),
      wall(300, 300, 100, 300),
      wall(100, 300, 100, 100),
    ];
    const poly = visibilityPolygon({ x: 200, y: 200 }, room, bounds);
    expect(pointInPolygon({ x: 150, y: 150 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 50, y: 50 }, poly)).toBe(false);
    expect(pointInPolygon({ x: 350, y: 200 }, poly)).toBe(false);
  });

  it('normalise la vision des anciens jetons', () => {
    expect(normalizeSight(undefined)).toEqual({ enabled: true, range: null, darkvision: 0 });
    expect(normalizeSight({ enabled: false, range: 0, darkvision: 12 })).toEqual({
      enabled: false,
      range: null,
      darkvision: 12,
    });
  });
});
