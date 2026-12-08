import {
  cellDistance,
  formatDistance,
  type GridGeometry,
  hexCorners,
  hexToPixel,
  movementBlocked,
  nearestWall,
  normalizeSight,
  pixelToHex,
  rectPoints,
  snapToGrid,
  snapWallPoint,
  type Wall,
  type WallKind,
} from '@onlineboard/engine';
import type { Drawing, LightDoc, RegionDoc, Scene, Token, WallDoc, WithId } from '@onlineboard/shared';
import {
  Application,
  Container,
  type FederatedPointerEvent,
  Graphics,
  Sprite,
  Text,
  type Texture,
  UPDATE_PRIORITY,
} from 'pixi.js';
import { RegionLayer } from './RegionLayer';
import { C, clamp, hex, TokenSprite } from './TokenSprite';
import { loadTexture, loadVideoTexture } from './textures';
import { VisionLayer } from './VisionLayer';

export type Tool = 'select' | 'measure' | 'draw' | 'ping' | 'walls' | 'lights' | 'regions';

export interface Viewer {
  uid: string;
  isGM: boolean;
  color: string;
}

export interface RemoteCursor {
  uid: string;
  name: string;
  color: string;
  x: number;
  y: number;
  /** Origine d'une mesure en cours. */
  mx?: number;
  my?: number;
}

export interface RemoteDrag {
  x: number;
  y: number;
  by: string;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface BoardCallbacks {
  onSelect(id: string | null): void;
  onTokenDrag(id: string, x: number, y: number): void;
  onTokenDrop(id: string, x: number, y: number): void;
  onTokenDoubleClick?(id: string): void;
  onCursor(pos: { x: number; y: number; mx?: number; my?: number } | null): void;
  onPing(x: number, y: number): void;
  onDrawEnd(points: number[]): void;
  onCameraChange?(cam: Camera): void;
  /** Vision (phase 5) */
  onWallAdd?(w: WallDoc): void;
  onWallSelect?(id: string | null): void;
  onDoorToggle?(id: string): void;
  onLightAdd?(x: number, y: number): void;
  onLightSelect?(id: string | null): void;
  onLightMove?(id: string, x: number, y: number): void;
  onMoveBlocked?(): void;
  /** Automatisation (phase 5.3) */
  onRegionAdd?(points: number[]): void;
  onRegionSelect?(id: string | null): void;
}

const MIN_SCALE = 0.08;
const MAX_SCALE = 6;
const MONO = 'IBM Plex Mono, monospace';

/**
 * Moteur du plateau 2D (PixiJS, imperatif, hors arbre React).
 * React lui pousse l'etat (scene, jetons, dessins, curseurs) et recoit des evenements.
 */
/** Methodes sans effet sur le rendu : pas de frame supplementaire. */
const READ_ONLY = new Set(['constructor', 'tick', 'renderFrame', 'updateVision', 'fogImage', 'tokenVisible']);

export class BoardEngine {
  readonly app: Application;
  private readonly el: HTMLElement;
  private readonly cb: BoardCallbacks;
  private viewer: Viewer = { uid: '', isGM: false, color: '#dc4f2f' };
  private tool: Tool = 'select';
  private drawColor = '#dc4f2f';

  private readonly world = new Container();
  private readonly sceneLayer = new Container();
  private readonly sceneFrame = new Graphics();
  private readonly gridLayer = new Graphics();
  private readonly drawingLayer = new Container();
  private readonly tokenLayer = new Container({ sortableChildren: true });
  private readonly fxLayer = new Container();
  private readonly cursorLayer = new Container();
  private readonly measureG = new Graphics();
  private readonly measureLabel = new Text({
    text: '',
    style: { fontFamily: MONO, fontSize: 13, fill: C.vellum50, fontWeight: '500' },
    resolution: 2,
  });
  private readonly measureLabelBg = new Graphics();
  private readonly snapHint = new Graphics();
  private readonly strokeG = new Graphics();

  private scene: WithId<Scene> | null = null;
  private bgSprite: Sprite | null = null;
  private bgVideo: HTMLVideoElement | null = null;
  private bgUrl: string | null = null;
  private tokens = new Map<string, TokenSprite>();
  private remoteDrags: Record<string, RemoteDrag> = {};
  private pendingDrops = new Map<string, { x: number; y: number; at: number }>();
  private selectedId: string | null = null;
  private turnId: string | null = null;
  private cursors = new Map<string, Container>();
  private remoteMeasures = new Graphics();
  private vision: VisionLayer | null = null;
  private walls: WithId<WallDoc>[] = [];
  private wallsReady = false;
  private lights: WithId<LightDoc>[] = [];
  private visionDirty = true;
  private wallKind: WallKind = 'wall';
  private wallStart: { x: number; y: number } | null = null;
  private lightDrag: { id: string; moved: boolean; x: number; y: number } | null = null;
  private readonly regionLayer = new RegionLayer();
  private regionDrag: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    hit: string | null;
  } | null = null;

  // Interaction
  private mode: 'idle' | 'pan' | 'drag' | 'measure' | 'draw' | 'light' | 'region' = 'idle';
  private panStart = { x: 0, y: 0, wx: 0, wy: 0 };
  private dragToken: TokenSprite | null = null;
  private dragOffset = { x: 0, y: 0 };
  private dragMoved = false;
  private measureFrom: { x: number; y: number } | null = null;
  private stroke: number[] = [];
  private spaceDown = false;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; scale: number; cx: number; cy: number } | null = null;
  private lastTap = { id: '', at: 0 };
  private destroyed = false;
  private cleanup: Array<() => void> = [];

  /** Rendu a la demande : une frame n'est dessinee que si quelque chose a change. */
  private dirty = true;
  private lastRender = 0;

  private constructor(el: HTMLElement, cb: BoardCallbacks) {
    this.el = el;
    this.cb = cb;
    this.app = new Application();
    // Tout appel de methode du moteur (API publique, gestionnaires d'evenements) peut modifier la scene :
    // on marque la frame comme a redessiner. Le tick et la boucle de rendu sont exclus.
    const proto = BoardEngine.prototype as unknown as Record<string, unknown>;
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (READ_ONLY.has(key)) continue;
      const fn = proto[key];
      if (typeof fn !== 'function') continue;
      (this as unknown as Record<string, unknown>)[key] = function (this: BoardEngine, ...args: unknown[]) {
        this.dirty = true;
        return (fn as (...a: unknown[]) => unknown).apply(this, args);
      };
    }
  }

  /** Incremente a chaque recalcul du brouillard (la vue 3D s'en sert pour se mettre a jour). */
  fogVersion = 0;

  /** Brouillard du joueur en image (alpha = obscurite), a l'echelle de la scene ; null si aucun. */
  fogImage(): HTMLCanvasElement | null {
    if (this.viewer.isGM) return null;
    return this.vision?.fogCanvas() ?? null;
  }

  /** Le jeton est-il visible du spectateur (meme logique que le plateau 2D) ? */
  tokenVisible(id: string): boolean {
    return this.tokens.get(id)?.visible ?? false;
  }

  /** Force le rendu de la prochaine frame (textures chargees en asynchrone, etc.). */
  invalidate() {
    this.dirty = true;
  }

  private renderFrame() {
    this.tick();
    const now = performance.now();
    const playing = !!this.bgVideo && !this.bgVideo.paused;
    // Filet de securite : une frame toutes les 250 ms au repos (chargements d'images, etc.)
    if (this.visionDirty) {
      this.visionDirty = false;
      this.updateVision();
      this.dirty = true;
    }
    if (this.dirty || playing || now - this.lastRender > 250) {
      this.dirty = false;
      this.lastRender = now;
      this.app.render();
    }
  }

  static async create(el: HTMLElement, cb: BoardCallbacks): Promise<BoardEngine> {
    const engine = new BoardEngine(el, cb);
    await engine.app.init({
      resizeTo: el,
      background: C.night950,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });
    if (engine.destroyed) {
      engine.app.destroy(true);
      return engine;
    }
    engine.setup();
    return engine;
  }

  // ======================= Mise en place =======================

  private setup() {
    const { app } = this;
    this.el.appendChild(app.canvas);
    app.canvas.style.display = 'block';
    app.canvas.style.touchAction = 'none';

    this.vision = new VisionLayer(app.renderer, {
      onDoorClick: (id) => {
        if (this.tool === 'select') this.cb.onDoorToggle?.(id);
      },
      onLightDown: (id, e) => {
        if (this.tool !== 'lights') return;
        this.cb.onLightSelect?.(id);
        this.vision?.setSelectedLight(id);
        const l = this.lights.find((x) => x.id === id);
        const p = this.world.toLocal(e.global);
        this.mode = 'light';
        this.lightDrag = { id, moved: false, x: l?.x ?? p.x, y: l?.y ?? p.y };
      },
    });
    this.measureLabel.anchor.set(0.5, 1);
    this.fxLayer.addChild(
      this.snapHint,
      this.remoteMeasures,
      this.measureG,
      this.measureLabelBg,
      this.measureLabel,
      this.strokeG,
    );
    this.world.addChild(
      this.sceneFrame,
      this.sceneLayer,
      this.gridLayer,
      this.vision.glow,
      this.drawingLayer,
      this.regionLayer.container,
      this.tokenLayer,
      this.vision.overlay,
      this.vision.edit,
      this.fxLayer,
      this.cursorLayer,
    );
    app.stage.addChild(this.world);

    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.stage.on('pointerdown', (e) => this.onStageDown(e));
    app.stage.on('globalpointermove', (e) => this.onMove(e));
    app.stage.on('pointerup', (e) => this.onUp(e));
    app.stage.on('pointerupoutside', (e) => this.onUp(e));

    const canvas = app.canvas;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      this.zoomAt(e.offsetX, e.offsetY, this.world.scale.x * factor);
    };
    const onLeave = () => this.cb.onCursor(null);
    const onContext = (e: MouseEvent) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && this.wallStart) {
        this.wallStart = null;
        this.vision?.previewG.clear();
        this.dirty = true;
      }
      if (e.code === 'Space' && !isTyping(e)) {
        this.spaceDown = true;
        canvas.style.cursor = 'grab';
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        this.spaceDown = false;
        canvas.style.cursor = '';
      }
    };
    const onTouchDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.touches.size === 2) this.startPinch();
    };
    const onTouchMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pinch && this.touches.size === 2) this.updatePinch();
    };
    const onTouchUp = (e: PointerEvent) => {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    };
    const onResize = () => this.emitCamera();
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('contextmenu', onContext);
    canvas.addEventListener('pointerdown', onTouchDown);
    canvas.addEventListener('pointermove', onTouchMove);
    canvas.addEventListener('pointerup', onTouchUp);
    canvas.addEventListener('pointercancel', onTouchUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    app.renderer.on('resize', onResize);
    this.cleanup.push(() => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('contextmenu', onContext);
      canvas.removeEventListener('pointerdown', onTouchDown);
      canvas.removeEventListener('pointermove', onTouchMove);
      canvas.removeEventListener('pointerup', onTouchUp);
      canvas.removeEventListener('pointercancel', onTouchUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });

    app.ticker.remove(app.render, app);
    app.ticker.add(() => this.renderFrame(), undefined, UPDATE_PRIORITY.LOW);
    const pointerDirty = () => {
      this.dirty = true;
    };
    for (const ev of ['pointermove', 'pointerdown', 'pointerup', 'wheel'] as const) {
      canvas.addEventListener(ev, pointerDirty, { passive: true });
      this.cleanup.push(() => canvas.removeEventListener(ev, pointerDirty));
    }
  }

  destroy() {
    this.destroyed = true;
    for (const f of this.cleanup) f();
    this.bgVideo?.pause();
    this.vision?.destroy();
    if (this.app.renderer) this.app.destroy(true, { children: true });
  }

  // ======================= API publique =======================

  setViewer(v: Viewer) {
    this.viewer = v;
    this.regionLayer.container.visible = v.isGM;
    this.refreshTokens();
  }

  setTool(t: Tool) {
    this.tool = t;
    this.cancelInteraction();
    this.app.canvas.style.cursor = t === 'select' ? '' : 'crosshair';
    this.vision?.setEditing(t === 'walls' || t === 'lights');
    if (t !== 'walls') this.vision?.setSelectedWall(null);
    if (t !== 'lights') this.vision?.setSelectedLight(null);
    this.regionLayer.setEditing(t === 'regions');
    if (t !== 'regions') this.regionLayer.setSelected(null);
  }

  /** Regions des declencheurs (MJ). */
  setRegions(list: WithId<RegionDoc>[]) {
    this.regionLayer.setRegions(list);
  }

  selectRegion(id: string | null) {
    this.regionLayer.setSelected(id);
  }

  setWallKind(k: WallKind) {
    this.wallKind = k;
  }

  /** null = murs pas encore charges : le brouillard reste ferme (sinon la memoire d'exploration voit tout). */
  setWalls(list: WithId<WallDoc>[] | null) {
    this.walls = list ?? [];
    this.wallsReady = list !== null;
    this.visionDirty = true;
  }

  setLights(list: WithId<LightDoc>[]) {
    this.lights = list;
    this.visionDirty = true;
  }

  selectWall(id: string | null) {
    this.vision?.setSelectedWall(id);
  }

  selectLight(id: string | null) {
    this.vision?.setSelectedLight(id);
  }

  /** Remise a zero locale de l'exploration (le MJ l'a demandee). */
  resetExploration() {
    this.vision?.resetExplored();
    this.visionDirty = true;
  }

  /** Un joueur peut-il amener ce jeton ici sans traverser de mur ? */
  canMoveTo(id: string, x: number, y: number): boolean {
    if (this.viewer.isGM || !this.scene?.vision) return true;
    const t = this.tokens.get(id);
    if (!t) return true;
    return !movementBlocked({ x: t.data.x, y: t.data.y }, { x, y }, this.walls as unknown as Wall[]);
  }

  /** Le spectateur voit-il au moins quelque chose (brouillard actif) ? */
  get visionState(): { active: boolean; hasSight: boolean } {
    return { active: !!this.vision?.active && !this.viewer.isGM, hasSight: this.vision?.hasSight ?? false };
  }

  setDrawColor(color: string) {
    this.drawColor = color;
  }

  get grid(): GridGeometry {
    const g = this.scene?.grid;
    return g
      ? { type: g.type, size: g.size, offsetX: g.offsetX, offsetY: g.offsetY }
      : { type: 'none', size: 70, offsetX: 0, offsetY: 0 };
  }

  setScene(scene: WithId<Scene> | null) {
    const prev = this.scene;
    this.scene = scene;
    this.visionDirty = true;
    if (!scene) {
      this.clearBackground();
      this.sceneFrame.clear();
      this.gridLayer.clear();
      return;
    }
    // Cadre + fond uni
    this.sceneFrame
      .clear()
      .rect(-6, -6, scene.width + 12, scene.height + 12)
      .fill({ color: 0x000000, alpha: 0.35 })
      .rect(0, 0, scene.width, scene.height)
      .fill({ color: hex(scene.bgColor) })
      .stroke({ color: C.night700, width: 2 });

    const url = scene.background?.url ?? null;
    if (url !== this.bgUrl) {
      this.clearBackground();
      this.bgUrl = url;
      if (url && scene.background?.kind === 'video') {
        const { texture, video } = loadVideoTexture(url);
        this.bgVideo = video;
        this.setBackgroundTexture(texture);
      } else if (url) {
        loadTexture(url)
          .then((tex) => {
            if (this.bgUrl === url && !this.destroyed) this.setBackgroundTexture(tex);
          })
          .catch(() => {});
      }
    } else if (this.bgSprite) {
      this.bgSprite.width = scene.width;
      this.bgSprite.height = scene.height;
    }
    this.drawGrid();
    if (!prev || prev.id !== scene.id) this.fitScene();
    else this.refreshTokens();
  }

  setTokens(list: WithId<Token>[]) {
    this.visionDirty = true;
    const seen = new Set<string>();
    const ctx = this.tokenCtx();
    for (const t of list) {
      seen.add(t.id);
      let sprite = this.tokens.get(t.id);
      if (!sprite) {
        sprite = new TokenSprite(t, ctx);
        this.bindToken(sprite);
        this.tokens.set(t.id, sprite);
        this.tokenLayer.addChild(sprite);
      } else {
        sprite.update(t, ctx);
      }
      // Ne pas faire "sauter" un jeton qu'on est en train de deplacer ou qui vient d'etre pose
      if (this.dragToken !== sprite) {
        const pending = this.pendingDrops.get(t.id);
        if (
          pending &&
          (Math.abs(pending.x - t.x) > 0.5 || Math.abs(pending.y - t.y) > 0.5) &&
          Date.now() - pending.at < 3000
        ) {
          sprite.target = { x: pending.x, y: pending.y };
        } else {
          this.pendingDrops.delete(t.id);
          const remote = this.remoteDrags[t.id];
          sprite.target =
            remote && remote.by !== this.viewer.uid ? { x: remote.x, y: remote.y } : { x: t.x, y: t.y };
        }
      }
      sprite.setSelected(t.id === this.selectedId);
      sprite.setTurn(t.id === this.turnId);
    }
    for (const [id, sprite] of this.tokens) {
      if (!seen.has(id)) {
        sprite.destroy({ children: true });
        this.tokens.delete(id);
        if (this.selectedId === id) this.select(null);
      }
    }
  }

  setRemoteDrags(drags: Record<string, RemoteDrag>) {
    this.remoteDrags = drags;
    for (const [id, sprite] of this.tokens) {
      if (sprite === this.dragToken) continue;
      const d = drags[id];
      if (d && d.by !== this.viewer.uid) sprite.target = { x: d.x, y: d.y };
      else if (!this.pendingDrops.has(id)) sprite.target = { x: sprite.data.x, y: sprite.data.y };
    }
  }

  setDrawings(list: WithId<Drawing>[]) {
    for (const c of this.drawingLayer.removeChildren()) c.destroy();
    for (const d of list) {
      const g = new Graphics();
      drawPolyline(g, d.points, hex(d.color), d.width);
      this.drawingLayer.addChild(g);
    }
  }

  setCursors(list: RemoteCursor[]) {
    const seen = new Set<string>();
    const s = 1 / this.world.scale.x;
    this.remoteMeasures.clear();
    for (const c of list) {
      seen.add(c.uid);
      let node = this.cursors.get(c.uid);
      if (!node) {
        node = new Container();
        const arrow = new Graphics()
          .poly([0, 0, 0, 16, 4.5, 12, 8, 19, 10.5, 18, 7, 11, 12, 11])
          .fill({ color: hex(c.color) })
          .stroke({ color: C.night950, width: 1.2 });
        const label = new Text({
          text: c.name,
          style: { fontFamily: MONO, fontSize: 11, fill: C.night950, fontWeight: '500' },
          resolution: 2,
        });
        label.position.set(14, 16);
        const bg = new Graphics()
          .rect(10, 14, label.width + 8, label.height + 4)
          .fill({ color: hex(c.color) });
        node.addChild(arrow, bg, label);
        this.cursorLayer.addChild(node);
        this.cursors.set(c.uid, node);
      }
      node.position.set(c.x, c.y);
      node.scale.set(s);
      if (c.mx !== undefined && c.my !== undefined) {
        this.drawMeasure(this.remoteMeasures, { x: c.mx, y: c.my }, { x: c.x, y: c.y }, hex(c.color), true);
      }
    }
    for (const [uid, node] of this.cursors) {
      if (!seen.has(uid)) {
        node.destroy({ children: true });
        this.cursors.delete(uid);
      }
    }
  }

  /** Anneaux concentriques animes. */
  ping(x: number, y: number, color: string) {
    const g = new Graphics();
    g.position.set(x, y);
    this.fxLayer.addChild(g);
    const start = performance.now();
    const col = hex(color);
    const anim = () => {
      this.dirty = true;
      const t = (performance.now() - start) / 1600;
      if (t >= 1 || this.destroyed) {
        this.app.ticker?.remove(anim);
        g.destroy();
        return;
      }
      const s = 1 / this.world.scale.x;
      g.clear();
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.4 + i * 0.22) % 1;
        g.circle(0, 0, (12 + k * 70) * s).stroke({
          color: col,
          width: 3 * s,
          alpha: (1 - k) * (1 - t * 0.6),
        });
      }
      g.rect(-5 * s, -5 * s, 10 * s, 10 * s).fill({ color: col, alpha: 1 - t });
      g.rotation = Math.PI / 4;
    };
    this.app.ticker.add(anim);
  }

  /** Jeton du combattant dont c'est le tour (tracker de combat). */
  setTurnToken(id: string | null) {
    if (this.turnId === id) return;
    this.tokens.get(this.turnId ?? '')?.setTurn(false);
    this.turnId = id;
    this.tokens.get(id ?? '')?.setTurn(true);
  }

  select(id: string | null) {
    if (this.selectedId === id) return;
    this.tokens.get(this.selectedId ?? '')?.setSelected(false);
    this.selectedId = id;
    this.tokens.get(id ?? '')?.setSelected(true);
    this.cb.onSelect(id);
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return this.world.toLocal({ x: clientX - rect.left, y: clientY - rect.top });
  }

  snap(p: { x: number; y: number }, cells = 1) {
    return snapToGrid(this.grid, p, cells);
  }

  getCamera(): Camera {
    const s = this.world.scale.x;
    return {
      x: (this.app.screen.width / 2 - this.world.x) / s,
      y: (this.app.screen.height / 2 - this.world.y) / s,
      scale: s,
    };
  }

  centerOn(x: number, y: number, scale = this.world.scale.x) {
    const s = clamp(scale, MIN_SCALE, MAX_SCALE);
    this.world.scale.set(s);
    this.world.position.set(this.app.screen.width / 2 - x * s, this.app.screen.height / 2 - y * s);
    this.emitCamera();
  }

  fitScene() {
    if (!this.scene) return;
    const { width, height } = this.app.screen;
    const s = Math.min((width - 80) / this.scene.width, (height - 80) / this.scene.height);
    this.centerOn(this.scene.width / 2, this.scene.height / 2, clamp(s, MIN_SCALE, 2));
  }

  zoomBy(factor: number) {
    this.zoomAt(this.app.screen.width / 2, this.app.screen.height / 2, this.world.scale.x * factor);
  }

  // ======================= Rendu =======================

  private tokenCtx() {
    return { gridSize: this.scene?.grid.size ?? 70, isGM: this.viewer.isGM, uid: this.viewer.uid };
  }

  private refreshTokens() {
    const ctx = this.tokenCtx();
    for (const sprite of this.tokens.values()) sprite.update(sprite.data, ctx);
  }

  private clearBackground() {
    this.bgSprite?.destroy();
    this.bgSprite = null;
    this.bgVideo?.pause();
    this.bgVideo = null;
    this.bgUrl = null;
  }

  private setBackgroundTexture(tex: Texture) {
    if (!this.scene) return;
    this.bgSprite?.destroy();
    this.bgSprite = new Sprite(tex);
    this.bgSprite.width = this.scene.width;
    this.bgSprite.height = this.scene.height;
    this.sceneLayer.addChild(this.bgSprite);
  }

  private drawGrid() {
    const g = this.gridLayer;
    g.clear();
    const scene = this.scene;
    if (!scene || scene.grid.type === 'none' || scene.grid.opacity <= 0) return;
    const geo = this.grid;
    const { width: W, height: H } = scene;
    const color = hex(scene.grid.color);
    if (geo.type === 'square') {
      const s = geo.size;
      const x0 = ((geo.offsetX % s) + s) % s;
      const y0 = ((geo.offsetY % s) + s) % s;
      for (let x = x0; x <= W; x += s) g.moveTo(x, 0).lineTo(x, H);
      for (let y = y0; y <= H; y += s) g.moveTo(0, y).lineTo(W, y);
    } else {
      // Couvre la scene avec les hexagones dont le centre est a l'interieur (+ marge)
      const corners = [
        pixelToHex(geo, { x: 0, y: 0 }),
        pixelToHex(geo, { x: W, y: 0 }),
        pixelToHex(geo, { x: 0, y: H }),
        pixelToHex(geo, { x: W, y: H }),
      ];
      const qs = corners.map((c) => c.q);
      const rs = corners.map((c) => c.r);
      const pad = 2;
      for (let q = Math.min(...qs) - pad; q <= Math.max(...qs) + pad; q++) {
        for (let r = Math.min(...rs) - pad; r <= Math.max(...rs) + pad; r++) {
          const c = hexToPixel(geo, { q, r });
          if (c.x < -geo.size || c.y < -geo.size || c.x > W + geo.size || c.y > H + geo.size) continue;
          g.poly(hexCorners(geo, c), true);
        }
      }
    }
    g.stroke({ color, width: 1, alpha: scene.grid.opacity, pixelLine: true });
    // Masque : la grille ne deborde pas de la scene
    const mask = new Graphics().rect(0, 0, W, H).fill(0xffffff);
    if (g.mask) (g.mask as Graphics).destroy();
    g.mask = mask;
    this.world.addChild(mask);
  }

  private drawMeasure(
    g: Graphics,
    a: { x: number; y: number },
    b: { x: number; y: number },
    color: number,
    remote = false,
  ) {
    const s = 1 / this.world.scale.x;
    g.moveTo(a.x, a.y)
      .lineTo(b.x, b.y)
      .stroke({ color, width: 3 * s, alpha: remote ? 0.7 : 1 });
    g.circle(a.x, a.y, 5 * s).fill({ color });
    g.circle(b.x, b.y, 7 * s).stroke({ color, width: 2 * s });
  }

  private updateMeasureLabel(a: { x: number; y: number }, b: { x: number; y: number }) {
    const scene = this.scene;
    if (!scene) return;
    const cells = cellDistance(this.grid, a, b);
    const s = 1 / this.world.scale.x;
    this.measureLabel.text = formatDistance(cells, scene.grid.unitPerCell, scene.grid.unit);
    this.measureLabel.scale.set(s);
    this.measureLabel.position.set(b.x, b.y - 14 * s);
    const w = this.measureLabel.width + 12 * s;
    const h = this.measureLabel.height + 6 * s;
    this.measureLabelBg
      .clear()
      .rect(b.x - w / 2, b.y - 14 * s - h + 3 * s, w, h)
      .fill({ color: C.night950, alpha: 0.9 })
      .stroke({ color: C.wax400, width: s });
  }

  private updateVision() {
    const scene = this.scene;
    const v = this.vision;
    if (!v) return;
    if (!scene) {
      v.overlay.visible = false;
      return;
    }
    const viewers = [];
    const tokenLights = [];
    for (const sprite of this.tokens.values()) {
      const d = sprite.data;
      if (d.light) tokenLights.push({ x: sprite.x, y: sprite.y, light: d.light });
      if (!this.viewer.isGM && d.layer === 'token' && d.ownerIds.includes(this.viewer.uid)) {
        // Pendant un glisser a travers un mur, la vue reste a la derniere position valide
        const through = sprite === this.dragToken && !this.canMoveTo(sprite.tokenId, sprite.x, sprite.y);
        const pos = through ? { x: d.x, y: d.y } : { x: sprite.x, y: sprite.y };
        viewers.push({ ...pos, sight: normalizeSight(d.sight) });
      }
    }
    v.update({
      sceneId: scene.id,
      width: scene.width,
      height: scene.height,
      gridSize: scene.grid.size,
      vision: scene.vision ?? null,
      walls: this.walls,
      wallsReady: this.wallsReady,
      lights: this.lights,
      viewers,
      tokenLights,
      isGM: this.viewer.isGM,
      uid: this.viewer.uid,
    });
    this.fogVersion++;
    // Jetons hors de vue : caches au joueur (sauf les siens)
    const fog = !this.viewer.isGM && !!scene.vision?.fog;
    for (const sprite of this.tokens.values()) {
      sprite.visible =
        !fog || sprite.data.ownerIds.includes(this.viewer.uid) || v.isVisible(sprite.x, sprite.y);
    }
  }

  private tick() {
    // Interpolation des jetons vers leur cible (deplacements distants / reception serveur)
    for (const sprite of this.tokens.values()) {
      if (sprite === this.dragToken) continue;
      const dx = sprite.target.x - sprite.x;
      const dy = sprite.target.y - sprite.y;
      if (dx === 0 && dy === 0) continue;
      this.dirty = true;
      if (sprite.data.sight || sprite.data.light || this.scene?.vision?.fog) this.visionDirty = true;
      if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) sprite.position.set(sprite.target.x, sprite.target.y);
      else sprite.position.set(sprite.x + dx * 0.3, sprite.y + dy * 0.3);
    }
  }

  // ======================= Camera =======================

  private zoomAt(sx: number, sy: number, scale: number) {
    const s = clamp(scale, MIN_SCALE, MAX_SCALE);
    const before = this.world.toLocal({ x: sx, y: sy });
    this.world.scale.set(s);
    this.world.position.set(sx - before.x * s, sy - before.y * s);
    this.emitCamera();
  }

  private startPinch() {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return;
    this.cancelInteraction();
    this.pinch = {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      scale: this.world.scale.x,
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  }

  private updatePinch() {
    const [a, b] = [...this.touches.values()];
    if (!a || !b || !this.pinch) return;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    this.world.position.set(this.world.x + cx - this.pinch.cx, this.world.y + cy - this.pinch.cy);
    this.pinch.cx = cx;
    this.pinch.cy = cy;
    this.zoomAt(cx, cy, this.pinch.scale * (dist / this.pinch.dist));
  }

  private emitCamera() {
    // Les elements a taille ecran constante (curseurs, mesures) suivent le zoom
    const s = 1 / this.world.scale.x;
    for (const node of this.cursors.values()) node.scale.set(s);
    this.vision?.setZoom(this.world.scale.x);
    this.regionLayer.setZoom(this.world.scale.x);
    this.cb.onCameraChange?.(this.getCamera());
  }

  // ======================= Interactions =======================

  private bindToken(sprite: TokenSprite) {
    sprite.on('pointerdown', (e: FederatedPointerEvent) => {
      if (this.pinch || e.button === 1 || this.spaceDown || e.altKey) return;
      if (this.tool !== 'select') return;
      e.stopPropagation();
      (document.activeElement as HTMLElement | null)?.blur?.();
      // Objets : selectionnables par le MJ uniquement
      if (sprite.data.layer === 'object' && !this.viewer.isGM) {
        this.startPan(e);
        return;
      }
      const now = performance.now();
      if (this.lastTap.id === sprite.tokenId && now - this.lastTap.at < 320) {
        this.cb.onTokenDoubleClick?.(sprite.tokenId);
      }
      this.lastTap = { id: sprite.tokenId, at: now };
      this.select(sprite.tokenId);
      if (!sprite.canMove()) return;
      const p = this.world.toLocal(e.global);
      this.mode = 'drag';
      this.dragToken = sprite;
      this.dragMoved = false;
      this.dragOffset = { x: sprite.x - p.x, y: sprite.y - p.y };
      sprite.zIndex = 100;
      this.app.canvas.style.cursor = 'grabbing';
    });
  }

  private startPan(e: FederatedPointerEvent) {
    this.mode = 'pan';
    this.panStart = { x: e.global.x, y: e.global.y, wx: this.world.x, wy: this.world.y };
    this.app.canvas.style.cursor = 'grabbing';
  }

  private onStageDown(e: FederatedPointerEvent) {
    if (this.pinch) return;
    // Cliquer sur le plateau rend la main aux raccourcis clavier (quitte le chat, etc.)
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = this.world.toLocal(e.global);
    if (e.altKey || (this.tool === 'ping' && e.button === 0)) {
      this.ping(p.x, p.y, this.viewer.color);
      this.cb.onPing(p.x, p.y);
      return;
    }
    if (this.tool === 'walls' && e.button === 2) {
      const was = this.wallStart;
      this.wallStart = null;
      this.vision?.previewG.clear();
      if (was) return;
    }
    if (e.button === 1 || e.button === 2 || this.spaceDown || this.tool === 'select') {
      if (this.tool === 'select' && e.button === 0 && !this.spaceDown) this.select(null);
      this.startPan(e);
      return;
    }
    if (this.tool === 'walls' && e.button === 0) {
      const q = this.wallPoint(p, e.shiftKey);
      if (!this.wallStart) {
        // Une extremite existante demarre un trace (pour prolonger) ; ailleurs sur un mur : selection
        const onEnd = this.walls.some(
          (w) =>
            (Math.abs(w.x1 - q.x) < 0.5 && Math.abs(w.y1 - q.y) < 0.5) ||
            (Math.abs(w.x2 - q.x) < 0.5 && Math.abs(w.y2 - q.y) < 0.5),
        );
        const hit = onEnd ? -1 : nearestWall(p, this.walls, 8 / this.world.scale.x);
        if (hit >= 0) {
          const id = this.walls[hit]!.id;
          this.vision?.setSelectedWall(id);
          this.cb.onWallSelect?.(id);
          return;
        }
        this.vision?.setSelectedWall(null);
        this.cb.onWallSelect?.(null);
        this.wallStart = q;
        return;
      }
      if (Math.hypot(q.x - this.wallStart.x, q.y - this.wallStart.y) < 2) {
        // Second clic au meme endroit : fin du trace
        this.wallStart = null;
        this.vision?.previewG.clear();
        return;
      }
      this.cb.onWallAdd?.({
        x1: this.wallStart.x,
        y1: this.wallStart.y,
        x2: q.x,
        y2: q.y,
        kind: this.wallKind,
        open: false,
        locked: false,
      });
      // Les portes se posent une a une ; les murs s'enchainent
      this.wallStart = this.wallKind === 'door' || this.wallKind === 'secret' ? null : q;
      if (!this.wallStart) this.vision?.previewG.clear();
      return;
    }
    if (this.tool === 'regions' && e.button === 0) {
      const q = this.wallPoint(p, e.shiftKey);
      this.mode = 'region';
      this.regionDrag = { from: q, to: q, hit: this.regionLayer.hit(p) };
      return;
    }
    if (this.tool === 'lights' && e.button === 0) {
      const q = this.snap(p);
      this.vision?.setSelectedLight(null);
      this.cb.onLightSelect?.(null);
      this.cb.onLightAdd?.(q.x, q.y);
      return;
    }
    if (this.tool === 'measure') {
      this.mode = 'measure';
      this.measureFrom = this.grid.type === 'none' ? p : this.snap(p);
      return;
    }
    if (this.tool === 'draw') {
      this.mode = 'draw';
      this.stroke = [round1(p.x), round1(p.y)];
    }
  }

  private onMove(e: FederatedPointerEvent) {
    if (this.pinch) return;
    const p = this.world.toLocal(e.global);
    if (this.tool === 'walls' && this.wallStart && this.mode === 'idle') {
      const q = this.wallPoint(p, e.shiftKey);
      const s = Math.max(2, (this.scene?.grid.size ?? 70) * 0.05);
      this.vision?.previewG
        .clear()
        .moveTo(this.wallStart.x, this.wallStart.y)
        .lineTo(q.x, q.y)
        .stroke({ color: C.vellum50, width: s, alpha: 0.8, cap: 'round' })
        .circle(q.x, q.y, s * 1.4)
        .fill({ color: C.vellum50 });
    }
    switch (this.mode) {
      case 'pan':
        this.world.position.set(
          this.panStart.wx + e.global.x - this.panStart.x,
          this.panStart.wy + e.global.y - this.panStart.y,
        );
        this.emitCamera();
        break;
      case 'drag': {
        const t = this.dragToken;
        if (!t) break;
        const nx = p.x + this.dragOffset.x;
        const ny = p.y + this.dragOffset.y;
        if (!this.dragMoved && Math.hypot(nx - t.x, ny - t.y) < 3) break;
        this.dragMoved = true;
        t.position.set(nx, ny);
        this.visionDirty = true;
        const snapped = this.snap({ x: nx, y: ny }, t.data.size);
        this.drawSnapHint(snapped, t.radius);
        this.cb.onTokenDrag(t.tokenId, nx, ny);
        break;
      }
      case 'measure': {
        if (!this.measureFrom) break;
        const to = this.grid.type === 'none' ? p : this.snap(p);
        this.measureG.clear();
        this.drawMeasure(this.measureG, this.measureFrom, to, C.wax400);
        this.updateMeasureLabel(this.measureFrom, to);
        this.cb.onCursor({ x: p.x, y: p.y, mx: this.measureFrom.x, my: this.measureFrom.y });
        return;
      }
      case 'region': {
        const d = this.regionDrag;
        if (!d) break;
        d.to = this.wallPoint(p, e.shiftKey);
        const big = Math.abs(d.to.x - d.from.x) > 2 && Math.abs(d.to.y - d.from.y) > 2;
        this.regionLayer.showPreview(big ? rectPoints(d.from, d.to) : null);
        break;
      }
      case 'light': {
        const d = this.lightDrag;
        if (!d) break;
        const q = this.snap(p);
        if (Math.hypot(q.x - d.x, q.y - d.y) < 1) break;
        d.moved = true;
        d.x = q.x;
        d.y = q.y;
        const l = this.lights.find((x) => x.id === d.id);
        if (l) {
          this.lights = this.lights.map((x) => (x.id === d.id ? { ...x, x: q.x, y: q.y } : x));
          this.visionDirty = true;
        }
        break;
      }
      case 'draw': {
        const lx = this.stroke[this.stroke.length - 2]!;
        const ly = this.stroke[this.stroke.length - 1]!;
        const minStep = 2 / this.world.scale.x;
        if (Math.hypot(p.x - lx, p.y - ly) >= minStep && this.stroke.length < 3998) {
          this.stroke.push(round1(p.x), round1(p.y));
          this.strokeG.clear();
          drawPolyline(this.strokeG, this.stroke, hex(this.drawColor), this.strokeWidth());
        }
        break;
      }
    }
    this.cb.onCursor({ x: p.x, y: p.y });
  }

  private onUp(_e: FederatedPointerEvent) {
    switch (this.mode) {
      case 'drag': {
        const t = this.dragToken;
        if (t && this.dragMoved) {
          const snapped = this.snap({ x: t.x, y: t.y }, t.data.size);
          const x = round1(snapped.x);
          const y = round1(snapped.y);
          if (!this.canMoveTo(t.tokenId, x, y)) {
            // Un mur barre le passage : le jeton revient a sa place
            t.target = { x: t.data.x, y: t.data.y };
            this.cb.onMoveBlocked?.();
            this.cb.onTokenDrop(t.tokenId, t.data.x, t.data.y);
            t.zIndex = t.data.layer === 'object' ? 0 : 10;
            this.snapHint.clear();
            this.visionDirty = true;
            break;
          }
          t.target = { x, y };
          this.pendingDrops.set(t.tokenId, { x, y, at: Date.now() });
          this.cb.onTokenDrop(t.tokenId, x, y);
        }
        if (t) t.zIndex = t.data.layer === 'object' ? 0 : 10;
        this.snapHint.clear();
        break;
      }
      case 'measure':
        this.measureG.clear();
        this.measureLabel.text = '';
        this.measureLabelBg.clear();
        this.measureFrom = null;
        break;
      case 'region': {
        const d = this.regionDrag;
        this.regionDrag = null;
        this.regionLayer.showPreview(null);
        if (!d) break;
        const min = Math.max(4, this.grid.size / 4);
        if (Math.abs(d.to.x - d.from.x) >= min && Math.abs(d.to.y - d.from.y) >= min) {
          this.cb.onRegionAdd?.(rectPoints(d.from, d.to).map(round1));
        } else {
          this.regionLayer.setSelected(d.hit);
          this.cb.onRegionSelect?.(d.hit);
        }
        break;
      }
      case 'light': {
        const d = this.lightDrag;
        if (d?.moved) this.cb.onLightMove?.(d.id, round1(d.x), round1(d.y));
        this.lightDrag = null;
        break;
      }
      case 'draw':
        if (this.stroke.length >= 4) this.cb.onDrawEnd(this.stroke);
        this.stroke = [];
        // Le trace local disparait quand le document revient du serveur
        setTimeout(() => this.strokeG.clear(), 600);
        break;
    }
    this.mode = 'idle';
    this.dragToken = null;
    this.app.canvas.style.cursor = this.tool === 'select' ? '' : 'crosshair';
  }

  private wallPoint(p: { x: number; y: number }, free: boolean) {
    if (free || this.grid.type === 'none') return { x: round1(p.x), y: round1(p.y) };
    return snapWallPoint(this.grid, p);
  }

  private cancelInteraction() {
    this.mode = 'idle';
    this.wallStart = null;
    this.lightDrag = null;
    this.regionDrag = null;
    this.regionLayer.showPreview(null);
    this.vision?.previewG.clear();
    this.dragToken = null;
    this.measureG.clear();
    this.measureLabel.text = '';
    this.measureLabelBg.clear();
    this.snapHint.clear();
    this.strokeG.clear();
  }

  private strokeWidth() {
    return Math.max(2, (this.scene?.grid.size ?? 70) * 0.05);
  }

  private drawSnapHint(c: { x: number; y: number }, r: number) {
    const g = this.snapHint;
    g.clear();
    if (this.grid.type === 'none') return;
    const s = 1 / this.world.scale.x;
    g.circle(c.x, c.y, r).stroke({ color: C.wax400, width: 2 * s, alpha: 0.8 });
    g.circle(c.x, c.y, 3 * s).fill({ color: C.wax400 });
  }
}

function drawPolyline(g: Graphics, pts: number[], color: number, width: number) {
  if (pts.length < 4) return;
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.stroke({ color, width, cap: 'round', join: 'round' });
}

const round1 = (v: number) => Math.round(v * 10) / 10;

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t?.closest('input, textarea, select, [contenteditable="true"]');
}
