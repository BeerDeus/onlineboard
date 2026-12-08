import type { RegionDoc, WithId } from '@onlineboard/shared';
import { Container, Graphics, Text } from 'pixi.js';
import { C, hex } from './TokenSprite';

const MONO = 'IBM Plex Mono, monospace';

/** Aire signee d'un polygone (pour choisir la plus petite region sous le curseur). */
function area(p: readonly number[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i]! * p[j + 1]! - p[j]! * p[i + 1]!;
  }
  return Math.abs(a / 2);
}

function inside(p: { x: number; y: number }, poly: readonly number[]): boolean {
  let ins = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2]!;
    const yi = poly[i * 2 + 1]!;
    const xj = poly[j * 2]!;
    const yj = poly[j * 2 + 1]!;
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

/**
 * Regions des declencheurs (MJ seulement) : contour discret en jeu, rempli et etiquete
 * quand l'outil Regions est actif.
 */
export class RegionLayer {
  readonly container = new Container({ eventMode: 'none' });
  readonly preview = new Graphics();
  private readonly shapes = new Graphics();
  private readonly labels = new Container();
  private regions: WithId<RegionDoc>[] = [];
  private selected: string | null = null;
  private editing = false;
  private zoom = 1;

  constructor() {
    this.container.addChild(this.shapes, this.labels, this.preview);
  }

  setRegions(list: WithId<RegionDoc>[]) {
    this.regions = list;
    this.draw();
  }

  setSelected(id: string | null) {
    this.selected = id;
    this.draw();
  }

  setEditing(on: boolean) {
    this.editing = on;
    if (!on) this.preview.clear();
    this.draw();
  }

  setZoom(scale: number) {
    this.zoom = scale;
    this.draw();
  }

  /** Region la plus petite contenant le point. */
  hit(p: { x: number; y: number }): string | null {
    let best: { id: string; a: number } | null = null;
    for (const r of this.regions) {
      if (!inside(p, r.points)) continue;
      const a = area(r.points);
      if (!best || a < best.a) best = { id: r.id, a };
    }
    return best?.id ?? null;
  }

  showPreview(points: number[] | null) {
    this.preview.clear();
    if (!points) return;
    const w = 2 / this.zoom;
    this.preview.poly(points).fill({ color: C.wax400, alpha: 0.18 }).stroke({ color: C.wax400, width: w });
  }

  private draw() {
    const g = this.shapes.clear();
    for (const t of this.labels.removeChildren()) t.destroy();
    const w = Math.max(1, 1.5 / this.zoom);
    for (const r of this.regions) {
      const color = hex(r.color);
      const sel = r.id === this.selected;
      if (this.editing || sel) {
        g.poly(r.points)
          .fill({ color, alpha: sel ? 0.28 : 0.14 })
          .stroke({ color: sel ? C.vellum50 : color, width: sel ? w * 2 : w, alpha: 0.95 });
        const label = new Text({
          text: r.name,
          style: { fontFamily: MONO, fontSize: 12, fill: C.vellum50, fontWeight: '500' },
          resolution: 2,
        });
        label.scale.set(1 / this.zoom);
        let minX = Number.POSITIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        for (let i = 0; i < r.points.length; i += 2) {
          minX = Math.min(minX, r.points[i]!);
          minY = Math.min(minY, r.points[i + 1]!);
        }
        label.position.set(minX + 4 / this.zoom, minY + 3 / this.zoom);
        this.labels.addChild(label);
      } else {
        // En jeu : simple rappel pour le MJ
        g.poly(r.points).stroke({ color, width: w, alpha: 0.35 });
      }
    }
  }

  destroy() {
    this.container.destroy({ children: true });
  }
}
