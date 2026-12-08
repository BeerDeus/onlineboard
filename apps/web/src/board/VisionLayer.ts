import {
  isDoor,
  pointInPolygon,
  type TokenLight,
  type TokenSight,
  visibilityPolygon,
  type Wall,
} from '@onlineboard/engine';
import type { LightDoc, SceneVision, WallDoc, WithId } from '@onlineboard/shared';
import {
  Container,
  type FederatedPointerEvent,
  FillGradient,
  Graphics,
  Matrix,
  type Renderer,
  RenderTexture,
  Sprite,
  Texture,
} from 'pixi.js';
import { C, hex } from './TokenSprite';

export interface VisionViewer {
  x: number;
  y: number;
  sight: TokenSight;
}

export interface VisionInput {
  sceneId: string;
  width: number;
  height: number;
  gridSize: number;
  vision: SceneVision | null;
  walls: WithId<WallDoc>[];
  wallsReady: boolean;
  lights: WithId<LightDoc>[];
  /** Jetons dont le spectateur partage la vision (ses jetons, ou rien pour le MJ). */
  viewers: VisionViewer[];
  /** Lumieres portees par les jetons visibles. */
  tokenLights: Array<{ x: number; y: number; light: TokenLight }>;
  isGM: boolean;
  uid: string;
}

export interface VisionHandlers {
  onDoorClick(id: string): void;
  onLightDown(id: string, e: FederatedPointerEvent): void;
}

interface LitArea {
  x: number;
  y: number;
  dim: number[];
  bright: number[];
  color: number;
  intensity: number;
  radius: number;
}

const FOG = 0x05090a;
/** Resolution des textures de brouillard (les bords sont adoucis par l'echantillonnage lineaire). */
const MAX_RT = 1600;

/**
 * Vision dynamique : polygones de visibilite (moteur pur), brouillard, obscurite, memoire d'exploration,
 * lueurs des lumieres, et edition (murs, portes, marqueurs de lumiere).
 */
export class VisionLayer {
  /** Lueurs (sous les jetons). */
  readonly glow = new Graphics();
  /** Brouillard / obscurite (au-dessus des jetons). */
  readonly overlay = new Sprite();
  /** Murs (MJ), portes, lumieres (MJ). */
  readonly edit = new Container();

  private readonly wallsG = new Graphics();
  readonly previewG = new Graphics();
  private readonly doors = new Container();
  private readonly lightMarks = new Container();

  private renderer: Renderer;
  private handlers: VisionHandlers;
  private k = 1;
  private rtSize = { w: 0, h: 0 };
  private fogRT: RenderTexture | null = null;
  private exploredRT: RenderTexture | null = null;
  private litRT: RenderTexture | null = null;
  private visRT: RenderTexture | null = null;
  private maskRT: RenderTexture | null = null;

  private sightPolys: number[][] = [];
  private darkPolys: number[][] = [];
  private lit: LitArea[] = [];
  private input: VisionInput | null = null;
  private exploredKey = '';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private selectedWall: string | null = null;
  private selectedLight: string | null = null;
  private staticLightCache = new Map<string, LitArea>();
  private wallsVersion = '';

  constructor(renderer: Renderer, handlers: VisionHandlers) {
    this.renderer = renderer;
    this.handlers = handlers;
    this.glow.blendMode = 'add';
    this.overlay.eventMode = 'none';
    this.edit.addChild(this.wallsG, this.previewG, this.lightMarks, this.doors);
  }

  destroy() {
    this.saveExplored();
    for (const rt of [this.fogRT, this.exploredRT, this.litRT, this.visRT, this.maskRT]) rt?.destroy(true);
  }

  // ======================= Calcul =======================

  /** Le point est-il visible du spectateur (joueur avec brouillard) ? */
  isVisible(x: number, y: number): boolean {
    const inp = this.input;
    if (!inp || inp.isGM || !inp.vision?.fog) return true;
    const p = { x, y };
    const dark = inp.vision.darkness > 0;
    if (this.darkPolys.some((poly) => pointInPolygon(p, poly))) return true;
    if (!this.sightPolys.some((poly) => pointInPolygon(p, poly))) return false;
    if (!dark) return true;
    return this.lit.some((l) => pointInPolygon(p, l.dim));
  }

  /** Brouillard courant en image (null si aucun brouillard affiche). */
  fogCanvas(): HTMLCanvasElement | null {
    if (!this.overlay.visible || !this.fogRT) return null;
    return this.renderer.extract.canvas({ target: this.fogRT }) as HTMLCanvasElement;
  }

  /** Le spectateur a-t-il au moins une source de vision ? */
  get hasSight(): boolean {
    return this.sightPolys.length > 0 || this.darkPolys.length > 0;
  }

  get active(): boolean {
    const v = this.input?.vision;
    return !!v && (v.fog || v.darkness > 0);
  }

  update(inp: VisionInput) {
    const sceneChanged = this.input?.sceneId !== inp.sceneId;
    this.input = inp;
    const v = inp.vision;
    const bounds = { width: inp.width, height: inp.height };
    const walls = inp.walls as unknown as Wall[];
    const wv = inp.walls
      .map((w) => `${w.id}${w.open ? 1 : 0}${w.x1},${w.y1},${w.x2},${w.y2}${w.kind}`)
      .join('|');
    if (wv !== this.wallsVersion || sceneChanged) {
      this.wallsVersion = wv;
      this.staticLightCache.clear();
    }
    this.drawEdit(inp);

    if (!v || (!v.fog && v.darkness <= 0)) {
      this.overlay.visible = false;
      this.glow.clear();
      this.sightPolys = [];
      this.darkPolys = [];
      this.lit = [];
      return;
    }
    this.ensureTextures(inp, sceneChanged);

    // Lumieres (fixes mises en cache tant que murs et lumiere ne changent pas)
    const g = inp.gridSize;
    const lit: LitArea[] = [];
    if (v.darkness > 0) {
      for (const l of inp.lights) {
        if (!l.on || (l.dim <= 0 && l.bright <= 0)) continue;
        const key = `${l.id}:${l.x},${l.y},${l.dim},${l.bright},${l.color},${l.intensity}`;
        let area = this.staticLightCache.get(key);
        if (!area) {
          area = this.litArea(
            l.x,
            l.y,
            l.bright * g,
            Math.max(l.dim, l.bright) * g,
            l.color,
            l.intensity,
            walls,
            bounds,
          );
          this.staticLightCache.set(key, area);
        }
        lit.push(area);
      }
      for (const t of inp.tokenLights) {
        const { bright, dim, color } = t.light;
        if (dim <= 0 && bright <= 0) continue;
        lit.push(this.litArea(t.x, t.y, bright * g, Math.max(dim, bright) * g, color, 1, walls, bounds));
      }
    }
    this.lit = lit;

    // Vision des jetons du joueur
    this.sightPolys = [];
    this.darkPolys = [];
    if (!inp.isGM && v.fog && inp.wallsReady) {
      for (const s of inp.viewers) {
        if (!s.sight.enabled) continue;
        const range = s.sight.range != null ? s.sight.range * g : null;
        this.sightPolys.push(visibilityPolygon(s, walls, bounds, range));
        if (v.darkness > 0 && s.sight.darkvision > 0) {
          const dv = Math.min(s.sight.darkvision * g, range ?? Number.POSITIVE_INFINITY);
          this.darkPolys.push(visibilityPolygon(s, walls, bounds, dv));
        }
      }
    }

    this.drawGlow(lit, v.darkness);
    this.composite(inp, v);
  }

  private litArea(
    x: number,
    y: number,
    bright: number,
    dim: number,
    color: string,
    intensity: number,
    walls: Wall[],
    bounds: { width: number; height: number },
  ): LitArea {
    return {
      x,
      y,
      dim: visibilityPolygon({ x, y }, walls, bounds, Math.max(dim, 1)),
      bright: bright > 0 ? visibilityPolygon({ x, y }, walls, bounds, bright) : [],
      color: hex(color),
      intensity,
      radius: Math.max(dim, 1),
    };
  }

  // ======================= Rendu =======================

  private ensureTextures(inp: VisionInput, sceneChanged: boolean) {
    const k = Math.min(1, MAX_RT / Math.max(inp.width, inp.height));
    const w = Math.max(1, Math.ceil(inp.width * k));
    const h = Math.max(1, Math.ceil(inp.height * k));
    if (!this.fogRT || w !== this.rtSize.w || h !== this.rtSize.h || sceneChanged) {
      this.saveExplored();
      for (const rt of [this.fogRT, this.exploredRT, this.litRT, this.visRT, this.maskRT]) rt?.destroy(true);
      const mk = () => RenderTexture.create({ width: w, height: h, antialias: false });
      this.fogRT = mk();
      this.exploredRT = mk();
      this.litRT = mk();
      this.visRT = mk();
      this.maskRT = mk();
      this.k = k;
      this.rtSize = { w, h };
      this.overlay.texture = this.fogRT;
      this.overlay.scale.set(1 / k);
      this.exploredKey = '';
    }
    // Memoire d'exploration propre a ce joueur et a cette scene
    const key = `ob:fog:${inp.sceneId}:${inp.uid}`;
    if (key !== this.exploredKey) {
      this.exploredKey = key;
      this.renderer.render({
        container: new Container(),
        target: this.exploredRT!,
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
      this.loadExplored(key, inp.vision?.resetAt ?? 0);
    }
  }

  private draw(container: Container, target: RenderTexture, clear: boolean) {
    this.renderer.render({
      container,
      target,
      clear,
      clearColor: [0, 0, 0, 0],
      transform: new Matrix().scale(this.k, this.k),
    });
  }

  private spriteOf(rt: RenderTexture, alpha = 1, blend: 'normal' | 'erase' = 'normal') {
    const s = new Sprite(rt);
    s.scale.set(1 / this.k);
    s.alpha = alpha;
    s.blendMode = blend;
    return s;
  }

  private composite(inp: VisionInput, v: SceneVision) {
    const W = inp.width;
    const H = inp.height;
    const dark = v.darkness > 0;
    const tmp: Container[] = [];
    const node = (...children: Container[]) => {
      const c = new Container();
      c.addChild(...children);
      tmp.push(c);
      return c;
    };

    // Zones eclairees (blanc : vive = 1, faible = 0.65)
    if (dark) {
      const g = new Graphics();
      for (const l of this.lit) g.poly(l.dim, true).fill({ color: 0xffffff, alpha: 0.65 });
      for (const l of this.lit)
        if (l.bright.length) g.poly(l.bright, true).fill({ color: 0xffffff, alpha: 1 });
      this.draw(node(g), this.litRT!, true);
    }

    const fog = new Graphics();
    const fogParts: Container[] = [fog];
    if (!inp.isGM && v.fog) {
      // Visible = vue des jetons (inter. zones eclairees si obscurite) + vision dans le noir
      const sight = new Graphics();
      for (const p of this.sightPolys) sight.poly(p, true).fill({ color: 0xffffff });
      if (dark) {
        const notSight = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000 });
        sight.blendMode = 'erase';
        this.draw(node(notSight, sight), this.maskRT!, true);
        const dv = new Graphics();
        for (const p of this.darkPolys) dv.poly(p, true).fill({ color: 0xffffff });
        this.draw(
          node(this.spriteOf(this.litRT!), this.spriteOf(this.maskRT!, 1, 'erase'), dv),
          this.visRT!,
          true,
        );
      } else {
        this.draw(node(sight), this.visRT!, true);
      }
      if (v.explore) this.draw(node(this.spriteOf(this.visRT!)), this.exploredRT!, false);
      fog.rect(0, 0, W, H).fill({ color: FOG, alpha: 1 });
      if (v.explore) fogParts.push(this.spriteOf(this.exploredRT!, dark ? 0.35 : 0.5, 'erase'));
      fogParts.push(this.spriteOf(this.visRT!, 1, 'erase'));
      this.scheduleSave();
    } else if (dark) {
      // MJ (apercu attenue) ou joueurs sans brouillard : obscurite percee par les lumieres
      fog.rect(0, 0, W, H).fill({ color: FOG, alpha: v.darkness * (inp.isGM ? 0.55 : 0.9) });
      fogParts.push(this.spriteOf(this.litRT!, 1, 'erase'));
    }
    this.draw(node(...fogParts), this.fogRT!, true);
    this.overlay.visible = true;
    for (const c of tmp) c.destroy({ children: true });
  }

  private drawGlow(lit: LitArea[], darkness: number) {
    const g = this.glow;
    g.clear();
    if (darkness <= 0) return;
    for (const l of lit) {
      const grad = new FillGradient({
        type: 'radial',
        center: { x: l.x, y: l.y },
        innerRadius: 0,
        outerCenter: { x: l.x, y: l.y },
        outerRadius: l.radius,
        colorStops: [
          { offset: 0, color: l.color },
          { offset: 1, color: 0x000000 },
        ],
        textureSpace: 'global',
      });
      g.poly(l.dim, true).fill({ fill: grad, alpha: 0.32 * l.intensity * Math.min(1, darkness + 0.3) });
    }
  }

  // ======================= Edition (murs, portes, lumieres) =======================

  private zoom = 1;
  /** Icones de portes et marqueurs : taille minimale a l'ecran quel que soit le zoom. */
  setZoom(scale: number) {
    this.zoom = scale;
    this.scaleIcons();
  }

  private scaleIcons() {
    const g = this.input?.gridSize ?? 70;
    const f = Math.max(1, 22 / (g * 0.3 * this.zoom));
    for (const c of this.doors.children) c.scale.set(f);
    const fl = Math.max(1, 14 / (g * 0.18 * this.zoom));
    for (const c of this.lightMarks.children) {
      // Les cercles de portee ne doivent pas grossir : seul le soleil est mis a l'echelle
      const sun = c.children?.[0];
      if (sun) sun.scale.set(fl);
    }
  }

  setSelectedWall(id: string | null) {
    this.selectedWall = id;
    if (this.input) this.drawEdit(this.input);
  }

  setSelectedLight(id: string | null) {
    this.selectedLight = id;
    if (this.input) this.drawEdit(this.input);
  }

  /** Mode edition : murs et lumieres visibles et cliquables (MJ). */
  private editing = false;
  setEditing(on: boolean) {
    this.editing = on;
    if (this.input) this.drawEdit(this.input);
  }

  private drawEdit(inp: VisionInput) {
    const g = this.wallsG;
    g.clear();
    const showWalls = inp.isGM && (this.editing || !!inp.vision?.fog || (inp.vision?.darkness ?? 0) > 0);
    const s = Math.max(2, inp.gridSize * 0.05);
    if (showWalls) {
      for (const w of inp.walls) {
        const color =
          w.kind === 'window'
            ? C.lapis400
            : w.kind === 'secret'
              ? 0x9a7bd0
              : w.kind === 'door'
                ? w.open
                  ? C.verdigris400
                  : C.ochre400
                : C.wax400;
        const sel = w.id === this.selectedWall;
        g.moveTo(w.x1, w.y1)
          .lineTo(w.x2, w.y2)
          .stroke({
            color: sel ? 0xffffff : color,
            width: sel ? s * 1.8 : s,
            alpha: this.editing ? 1 : 0.55,
            cap: 'round',
          });
        if (this.editing) {
          g.circle(w.x1, w.y1, s * 0.9).fill({ color });
          g.circle(w.x2, w.y2, s * 0.9).fill({ color });
        }
      }
    }

    // Portes : icones cliquables (joueurs : portes visibles depuis leurs jetons)
    for (const c of this.doors.removeChildren()) c.destroy({ children: true });
    const size = inp.gridSize * 0.3;
    for (const w of inp.walls) {
      if (!isDoor(w, inp.isGM)) continue;
      const mx = (w.x1 + w.x2) / 2;
      const my = (w.y1 + w.y2) / 2;
      if (!inp.isGM && inp.vision?.fog && !this.doorSeen(w, mx, my)) continue;
      const icon = new Graphics();
      const tone = w.locked
        ? C.crimson500
        : w.open
          ? C.verdigris400
          : w.kind === 'secret'
            ? 0x9a7bd0
            : C.ochre400;
      icon
        .rect(-size / 2, -size / 2, size, size)
        .fill({ color: C.night950, alpha: 0.85 })
        .stroke({ color: tone, width: Math.max(1.5, size * 0.1) });
      if (w.open) {
        icon
          .moveTo(-size * 0.25, size * 0.3)
          .lineTo(-size * 0.25, -size * 0.3)
          .lineTo(size * 0.2, -size * 0.18);
        icon
          .lineTo(size * 0.2, size * 0.42)
          .lineTo(-size * 0.25, size * 0.3)
          .stroke({ color: tone, width: size * 0.08 });
      } else {
        icon
          .rect(-size * 0.22, -size * 0.3, size * 0.44, size * 0.6)
          .stroke({ color: tone, width: size * 0.08 });
        icon.circle(size * 0.1, 0, size * 0.05).fill({ color: tone });
      }
      icon.position.set(mx, my);
      // En edition, les icones laissent passer les clics (trace des murs)
      icon.eventMode = this.editing ? 'none' : 'static';
      icon.alpha = this.editing ? 0.6 : 1;
      icon.cursor = 'pointer';
      icon.label = `door:${w.id}`;
      icon.on('pointerdown', (e: FederatedPointerEvent) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        this.handlers.onDoorClick(w.id);
      });
      this.doors.addChild(icon);
    }

    // Marqueurs de lumiere (MJ)
    for (const c of this.lightMarks.removeChildren()) c.destroy({ children: true });
    if (inp.isGM && (this.editing || (inp.vision?.darkness ?? 0) > 0)) {
      const r = inp.gridSize * 0.18;
      for (const l of inp.lights) {
        const holder = new Container();
        const m = new Graphics();
        const rings = new Graphics();
        const sel = l.id === this.selectedLight;
        if (this.editing) {
          rings.circle(0, 0, l.dim * inp.gridSize).stroke({ color: hex(l.color), width: 1.5, alpha: 0.5 });
          if (l.bright > 0)
            rings
              .circle(0, 0, l.bright * inp.gridSize)
              .stroke({ color: hex(l.color), width: 1, alpha: 0.35 });
        }
        holder.addChild(m, rings);
        m.circle(0, 0, r)
          .fill({ color: l.on ? hex(l.color) : C.night700 })
          .stroke({ color: sel ? 0xffffff : C.night950, width: sel ? r * 0.35 : r * 0.2 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          m.moveTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3)
            .lineTo(Math.cos(a) * r * 1.75, Math.sin(a) * r * 1.75)
            .stroke({ color: l.on ? hex(l.color) : C.night700, width: r * 0.18 });
        }
        holder.position.set(l.x, l.y);
        rings.eventMode = 'none';
        m.eventMode = this.editing ? 'static' : 'none';
        m.cursor = 'grab';
        holder.label = `light:${l.id}`;
        m.on('pointerdown', (e: FederatedPointerEvent) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          this.handlers.onLightDown(l.id, e);
        });
        this.lightMarks.addChild(holder);
      }
    }
    this.scaleIcons();
  }

  /** Une porte est montree au joueur si l'un de ses cotes est visible (ou deja explore). */
  private doorSeen(w: WallDoc, mx: number, my: number): boolean {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const nx = -(w.y2 - w.y1) / len;
    const ny = (w.x2 - w.x1) / len;
    const d = 8;
    return this.isVisible(mx + nx * d, my + ny * d) || this.isVisible(mx - nx * d, my - ny * d);
  }

  // ======================= Memoire d'exploration (locale) =======================

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveExplored();
    }, 3000);
  }

  private saveExplored() {
    if (!this.exploredRT || !this.exploredKey || !this.input?.vision?.explore || this.input.isGM) return;
    try {
      const canvas = this.renderer.extract.canvas({ target: this.exploredRT }) as HTMLCanvasElement;
      const small = document.createElement('canvas');
      const f = Math.min(1, 512 / Math.max(canvas.width, canvas.height));
      small.width = Math.max(1, Math.round(canvas.width * f));
      small.height = Math.max(1, Math.round(canvas.height * f));
      small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
      localStorage.setItem(
        this.exploredKey,
        JSON.stringify({ at: Date.now(), data: small.toDataURL('image/webp', 0.7) }),
      );
    } catch {
      // Quota ou contexte perdu : la memoire d'exploration n'est qu'un confort
    }
  }

  private loadExplored(key: string, resetAt: number) {
    let saved: { at: number; data: string } | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      saved = null;
    }
    if (!saved || saved.at < resetAt) {
      localStorage.removeItem(key);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (this.exploredKey !== key || !this.exploredRT || !this.input) return;
      const s = new Sprite(Texture.from(img));
      s.width = this.input.width;
      s.height = this.input.height;
      const c = new Container();
      c.addChild(s);
      this.draw(c, this.exploredRT, false);
      c.destroy({ children: true });
      if (this.input) this.update(this.input);
    };
    img.src = saved.data;
  }

  /** Efface la memoire d'exploration locale (remise a zero par le MJ). */
  resetExplored() {
    if (this.exploredRT)
      this.renderer.render({
        container: new Container(),
        target: this.exploredRT,
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
    if (this.exploredKey) localStorage.removeItem(this.exploredKey);
  }
}
