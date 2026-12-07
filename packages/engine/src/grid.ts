/**
 * Geometrie de grille : alignement (snap) et distances pour grilles carrees et hexagonales.
 * Convention : `size` = distance entre les centres de deux cases adjacentes (en px).
 */

export type GridKind = 'square' | 'hex-pointy' | 'hex-flat' | 'none';

export interface GridGeometry {
  type: GridKind;
  size: number;
  offsetX: number;
  offsetY: number;
}

export interface Point {
  x: number;
  y: number;
}

const SQRT3 = Math.sqrt(3);

/** Rayon (centre -> sommet) d'un hexagone dont les centres voisins sont a `size`. */
export const hexRadius = (size: number) => size / SQRT3;

interface Axial {
  q: number;
  r: number;
}

function cubeRound(q: number, r: number): Axial {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq + 0, r: rr + 0 };
}

export function pixelToHex(g: GridGeometry, p: Point): Axial {
  const R = hexRadius(g.size);
  const x = p.x - g.offsetX;
  const y = p.y - g.offsetY;
  if (g.type === 'hex-pointy') {
    return cubeRound(((SQRT3 / 3) * x - y / 3) / R, ((2 / 3) * y) / R);
  }
  return cubeRound(((2 / 3) * x) / R, (-x / 3 + (SQRT3 / 3) * y) / R);
}

export function hexToPixel(g: GridGeometry, h: Axial): Point {
  const R = hexRadius(g.size);
  if (g.type === 'hex-pointy') {
    return { x: g.offsetX + R * SQRT3 * (h.q + h.r / 2), y: g.offsetY + R * 1.5 * h.r };
  }
  return { x: g.offsetX + R * 1.5 * h.q, y: g.offsetY + R * SQRT3 * (h.r + h.q / 2) };
}

/** Sommets d'un hexagone centre en `c` (pour le dessin). */
export function hexCorners(g: GridGeometry, c: Point): number[] {
  const R = hexRadius(g.size);
  const start = g.type === 'hex-pointy' ? -90 : 0;
  const pts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((start + 60 * i) * Math.PI) / 180;
    pts.push(c.x + R * Math.cos(a), c.y + R * Math.sin(a));
  }
  return pts;
}

/**
 * Aligne le centre d'un jeton de `cells` cases sur la grille.
 * Carre : taille impaire -> centre de case ; paire -> intersection.
 */
export function snapToGrid(g: GridGeometry, p: Point, cells = 1): Point {
  if (g.type === 'none' || g.size <= 0) return p;
  if (g.type === 'square') {
    const s = g.size;
    const even = Math.round(cells) % 2 === 0 && cells >= 1;
    const fx = (p.x - g.offsetX) / s;
    const fy = (p.y - g.offsetY) / s;
    if (even) return { x: g.offsetX + Math.round(fx) * s, y: g.offsetY + Math.round(fy) * s };
    return { x: g.offsetX + (Math.floor(fx) + 0.5) * s, y: g.offsetY + (Math.floor(fy) + 0.5) * s };
  }
  return hexToPixel(g, pixelToHex(g, p));
}

/** Distance en cases entre deux points (carre : 1-1-1 / Chebyshev ; hexa : distance hexagonale). */
export function cellDistance(g: GridGeometry, a: Point, b: Point): number {
  if (g.size <= 0) return 0;
  if (g.type === 'square') {
    const ca = snapToGrid(g, a, 1);
    const cb = snapToGrid(g, b, 1);
    return Math.max(Math.abs(ca.x - cb.x), Math.abs(ca.y - cb.y)) / g.size;
  }
  if (g.type === 'none') return Math.hypot(b.x - a.x, b.y - a.y) / g.size;
  const ha = pixelToHex(g, a);
  const hb = pixelToHex(g, b);
  const dq = ha.q - hb.q;
  const dr = ha.r - hb.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Libelle de distance, ex. "4 cases · 6 m". */
export function formatDistance(cells: number, unitPerCell: number, unit: string): string {
  const c = Math.round(cells * 10) / 10;
  const d = Math.round(cells * unitPerCell * 10) / 10;
  const n = (v: number) => String(v).replace('.', ',');
  if (unit === 'case') return `${n(c)} case${c > 1 ? 's' : ''}`;
  return `${n(d)} ${unit} · ${n(c)} case${c > 1 ? 's' : ''}`;
}
