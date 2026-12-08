/**
 * Declencheurs N2 : evenements de regions, filtres, probabilite. Logique pure (le client MJ execute).
 */
import { pointInPolygon } from './vision';

export interface Placed {
  id: string;
  x: number;
  y: number;
}

export interface Region {
  id: string;
  points: number[];
}

export interface RegionEvent {
  type: 'enter' | 'leave';
  regionId: string;
  tokenId: string;
}

export function inRegion(r: Region, x: number, y: number): boolean {
  return r.points.length >= 6 && pointInPolygon({ x, y }, r.points);
}

/** Le segment a -> b traverse-t-il la region (echantillonnage tous les `step` px) ? */
export function pathCrosses(
  r: Region,
  a: { x: number; y: number },
  b: { x: number; y: number },
  step = 10,
): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.min(400, Math.max(1, Math.ceil(d / step)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (inRegion(r, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return true;
  }
  return false;
}

/**
 * Evenements d'entree/sortie entre deux etats des jetons.
 * Un jeton qui traverse une region en un seul deplacement y « entre » (piege de couloir) puis en sort.
 * Un jeton qui apparait (nouveau) ne declenche rien.
 */
export function regionEvents(
  prev: ReadonlyMap<string, { x: number; y: number }>,
  next: readonly Placed[],
  regions: readonly Region[],
  step = 10,
): RegionEvent[] {
  const out: RegionEvent[] = [];
  for (const t of next) {
    const p = prev.get(t.id);
    if (!p || (p.x === t.x && p.y === t.y)) continue;
    for (const r of regions) {
      const was = inRegion(r, p.x, p.y);
      const now = inRegion(r, t.x, t.y);
      if (!was && now) out.push({ type: 'enter', regionId: r.id, tokenId: t.id });
      else if (was && !now) out.push({ type: 'leave', regionId: r.id, tokenId: t.id });
      else if (!was && !now && pathCrosses(r, p, t, step)) {
        out.push({ type: 'enter', regionId: r.id, tokenId: t.id });
        out.push({ type: 'leave', regionId: r.id, tokenId: t.id });
      }
    }
  }
  return out;
}

export interface WhoFilter {
  who: 'any' | 'pc' | 'npc' | 'named';
  name: string;
}

/** Le jeton satisfait-il le filtre « qui » ? Sans jeton (round, bouton), seul « any » passe. */
export function matchesWho(
  f: WhoFilter,
  token: { name: string; ownerIds: readonly string[] } | null,
): boolean {
  if (f.who === 'any') return true;
  if (!token) return false;
  if (f.who === 'pc') return token.ownerIds.length > 0;
  if (f.who === 'npc') return token.ownerIds.length === 0;
  const q = f.name.trim().toLowerCase();
  return !!q && token.name.toLowerCase().includes(q);
}

/** Tirage de probabilite (chance en %, bornee a 1..100). */
export function passesChance(chance: number, rng: () => number = Math.random): boolean {
  const c = Math.min(100, Math.max(0, Number.isFinite(chance) ? chance : 100));
  return c >= 100 || rng() * 100 < c;
}

/** Une jauge vient-elle de tomber a 0 (ou moins) ? */
export function crossedZero(prev: number | null | undefined, next: number | null | undefined): boolean {
  return prev != null && next != null && prev > 0 && next <= 0;
}

/** Rectangle normalise -> polygone (4 coins). */
export function rectPoints(a: { x: number; y: number }, b: { x: number; y: number }): number[] {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

/** Centre (moyenne des sommets) d'une region. */
export function regionCenter(points: readonly number[]): { x: number; y: number } {
  const n = points.length / 2;
  if (!n) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (let i = 0; i < points.length; i += 2) {
    x += points[i]!;
    y += points[i + 1]!;
  }
  return { x: x / n, y: y / n };
}

/** Remplace {jeton}, {region}, {round} dans un texte d'action. */
export function fillTemplate(text: string, vars: Record<string, string | number | null | undefined>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = vars[k];
    return v === undefined || v === null ? m : String(v);
  });
}
