/**
 * Murs, portes, lignes de vue et lumieres (geometrie pure, en pixels de scene).
 * Les polygones sont des tableaux aplatis [x0, y0, x1, y1, ...].
 */

import type { GridGeometry, Point } from './grid';

export const WALL_KINDS = ['wall', 'door', 'secret', 'window'] as const;
export type WallKind = (typeof WALL_KINDS)[number];
export const WALL_KIND_LABELS: Record<WallKind, string> = {
  wall: 'Mur',
  door: 'Porte',
  secret: 'Porte secrète',
  window: 'Fenêtre',
};

export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: WallKind;
  /** Portes : ouverte ? */
  open: boolean;
  /** Portes : verrouillee (les joueurs ne peuvent pas l'ouvrir). */
  locked: boolean;
}

export interface Light {
  x: number;
  y: number;
  /** Rayons en cases : lumiere vive puis faible. */
  bright: number;
  dim: number;
  color: string;
  /** 0..1 */
  intensity: number;
  on: boolean;
}

export const VISION_LIMITS = { walls: 2000, lights: 200, maxRadius: 120 } as const;

/** Bloque la vue : murs, portes et portes secretes fermees. Les fenetres laissent voir. */
export const blocksSight = (w: Pick<Wall, 'kind' | 'open'>) =>
  w.kind === 'wall' || ((w.kind === 'door' || w.kind === 'secret') && !w.open);

/** Bloque le deplacement : murs, fenetres, portes fermees. */
export const blocksMove = (w: Pick<Wall, 'kind' | 'open'>) =>
  w.kind === 'wall' || w.kind === 'window' || ((w.kind === 'door' || w.kind === 'secret') && !w.open);

/** Ce qu'un joueur voit d'un mur : une porte secrete est un mur. */
export const isDoor = (w: Pick<Wall, 'kind'>, isGM: boolean) =>
  w.kind === 'door' || (isGM && w.kind === 'secret');

const EPS = 1e-9;

/** Intersection des segments [p1,p2] et [p3,p4] : parametre t sur le premier (0..1) ou null. */
export function segmentIntersection(
  p1: Point,
  p2: Point,
  p3: Point,
  p4: Point,
): { t: number; u: number; x: number; y: number } | null {
  const dx1 = p2.x - p1.x;
  const dy1 = p2.y - p1.y;
  const dx2 = p4.x - p3.x;
  const dy2 = p4.y - p3.y;
  const den = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(den) < EPS) return null;
  const t = ((p3.x - p1.x) * dy2 - (p3.y - p1.y) * dx2) / den;
  const u = ((p3.x - p1.x) * dy1 - (p3.y - p1.y) * dx1) / den;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { t, u, x: p1.x + t * dx1, y: p1.y + t * dy1 };
}

/** Un deplacement de `from` a `to` traverse-t-il un mur bloquant ? */
export function movementBlocked(from: Point, to: Point, walls: Wall[]): Wall | null {
  if (Math.hypot(to.x - from.x, to.y - from.y) < 0.5) return null;
  for (const w of walls) {
    if (!blocksMove(w)) continue;
    const hit = segmentIntersection(from, to, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    // Toucher le mur au point de depart (jeton colle au mur) n'est pas une traversee
    if (hit && hit.t > 1e-6) return w;
  }
  return null;
}

/** Distance d'un point a un segment. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Index du mur le plus proche de `p` a moins de `maxDist`, ou -1. */
export function nearestWall(
  p: Point,
  walls: Array<Pick<Wall, 'x1' | 'y1' | 'x2' | 'y2'>>,
  maxDist: number,
): number {
  let best = -1;
  let bestD = maxDist;
  walls.forEach((w, i) => {
    const d = distanceToSegment(p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * Alignement des extremites de murs : sommets et milieux des cases (grille carree),
 * sommets et centres des hexagones, sinon arrondi au pixel.
 */
export function snapWallPoint(grid: GridGeometry, p: Point): Point {
  if (grid.type === 'square') {
    const h = grid.size / 2;
    return {
      x: Math.round((p.x - grid.offsetX) / h) * h + grid.offsetX,
      y: Math.round((p.y - grid.offsetY) / h) * h + grid.offsetY,
    };
  }
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

interface Seg {
  a: Point;
  b: Point;
}

/**
 * Polygone de visibilite depuis `origin` : balayage angulaire vers chaque extremite de segment
 * bloquant (+ et - epsilon), borne par le rectangle de la scene et, si `range` est donne, par un cercle.
 */
export function visibilityPolygon(
  origin: Point,
  walls: Wall[],
  bounds: { width: number; height: number },
  range: number | null = null,
): number[] {
  const segs: Seg[] = [];
  const minX = range == null ? -1 : origin.x - range;
  const maxX = range == null ? bounds.width + 1 : origin.x + range;
  const minY = range == null ? -1 : origin.y - range;
  const maxY = range == null ? bounds.height + 1 : origin.y + range;
  for (const w of walls) {
    if (!blocksSight(w)) continue;
    if (Math.max(w.x1, w.x2) < minX || Math.min(w.x1, w.x2) > maxX) continue;
    if (Math.max(w.y1, w.y2) < minY || Math.min(w.y1, w.y2) > maxY) continue;
    segs.push({ a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 } });
  }
  // Bornes : scene (legerement elargie) ou cercle de portee approche
  const W = bounds.width;
  const H = bounds.height;
  const box: Point[] = [
    { x: -1, y: -1 },
    { x: W + 1, y: -1 },
    { x: W + 1, y: H + 1 },
    { x: -1, y: H + 1 },
  ];
  for (let i = 0; i < 4; i++) segs.push({ a: box[i]!, b: box[(i + 1) % 4]! });
  const N = 64;
  if (range != null) {
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      // Polygone circonscrit (le cercle reste a l'interieur)
      const r = range / Math.cos(Math.PI / N);
      segs.push({
        a: { x: origin.x + Math.cos(a0) * r, y: origin.y + Math.sin(a0) * r },
        b: { x: origin.x + Math.cos(a1) * r, y: origin.y + Math.sin(a1) * r },
      });
    }
  }

  const angles: number[] = [];
  for (const s of segs) {
    for (const p of [s.a, s.b]) {
      const a = Math.atan2(p.y - origin.y, p.x - origin.x);
      angles.push(a - 1e-5, a, a + 1e-5);
    }
  }
  angles.sort((x, y) => x - y);

  const far = (range ?? Math.hypot(W, H)) * 2 + 10;
  const out: number[] = [];
  let lastA = Number.NaN;
  for (const a of angles) {
    if (Math.abs(a - lastA) < 1e-7) continue;
    lastA = a;
    const end = { x: origin.x + Math.cos(a) * far, y: origin.y + Math.sin(a) * far };
    let bestT = Number.POSITIVE_INFINITY;
    let hit: Point | null = null;
    for (const s of segs) {
      const r = segmentIntersection(origin, end, s.a, s.b);
      if (r && r.t < bestT) {
        bestT = r.t;
        hit = r;
      }
    }
    if (hit) out.push(Math.round(hit.x * 10) / 10, Math.round(hit.y * 10) / 10);
  }
  return out;
}

/** Point dans un polygone aplati (pair-impair). */
export function pointInPolygon(p: Point, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2]!;
    const yi = poly[i * 2 + 1]!;
    const xj = poly[j * 2]!;
    const yj = poly[j * 2 + 1]!;
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Une cible est-elle en ligne de vue (aucun mur bloquant entre les deux) ? */
export function hasLineOfSight(a: Point, b: Point, walls: Wall[]): boolean {
  for (const w of walls) {
    if (!blocksSight(w)) continue;
    const hit = segmentIntersection(a, b, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    if (hit && hit.t > 1e-6 && hit.t < 1 - 1e-6) return false;
  }
  return true;
}

/** Vision d'un jeton (portees en cases, null = illimitee). */
export interface TokenSight {
  enabled: boolean;
  range: number | null;
  darkvision: number;
}

export const DEFAULT_SIGHT: TokenSight = { enabled: true, range: null, darkvision: 0 };

/** Lumiere portee par un jeton (torche, lanterne…). */
export interface TokenLight {
  bright: number;
  dim: number;
  color: string;
}

export const LIGHT_PRESETS: Array<{ label: string; light: TokenLight | null }> = [
  { label: 'Aucune', light: null },
  { label: 'Bougie', light: { bright: 1, dim: 2, color: '#ffc46b' } },
  { label: 'Torche', light: { bright: 4, dim: 8, color: '#ffb347' } },
  { label: 'Lanterne', light: { bright: 6, dim: 12, color: '#ffd27a' } },
  { label: 'Lumière magique', light: { bright: 4, dim: 8, color: '#bcd7ff' } },
];

/** Normalise la vision d'un jeton (documents anterieurs : vision par defaut). */
export function normalizeSight(s: Partial<TokenSight> | null | undefined): TokenSight {
  return {
    enabled: s?.enabled ?? true,
    range: typeof s?.range === 'number' && s.range > 0 ? Math.min(s.range, VISION_LIMITS.maxRadius) : null,
    darkvision:
      typeof s?.darkvision === 'number' ? Math.max(0, Math.min(s.darkvision, VISION_LIMITS.maxRadius)) : 0,
  };
}

/** Bornes d'un polygone aplati. */
export function polygonBounds(poly: number[]): { x: number; y: number; width: number; height: number } {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]!);
    x1 = Math.max(x1, poly[i]!);
    y0 = Math.min(y0, poly[i + 1]!);
    y1 = Math.max(y1, poly[i + 1]!);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
