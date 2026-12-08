import {
  footprintScale,
  frameDistance,
  isClick,
  orbitPosition,
  sceneToWorld,
  snapElevation,
  snapToGrid,
} from '@onlineboard/engine';
import type { Scene, Token, WithId } from '@onlineboard/shared';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { disposeObject, type LoadedModel, loadModel, PALETTE } from './models';

export interface Table3DHandlers {
  onSelect: (id: string | null) => void;
  /** Deplacement demande (pixels de scene + altitude en cases). */
  onMove: (id: string, x: number, y: number, elevation: number) => void;
  onOpen: (id: string) => void;
  /** Le jeton peut-il etre deplace par ce spectateur ? */
  canMove: (id: string) => boolean;
}

export interface TokenView {
  isGM: boolean;
  uid: string;
  selectedId: string | null;
  turnTokenId: string | null;
  /** Visibilite calculee par le plateau 2D (brouillard). */
  visible: (id: string) => boolean;
}

interface TokenNode {
  id: string;
  data: WithId<Token>;
  group: THREE.Group;
  figure: THREE.Object3D | null;
  figureKey: string;
  billboard: THREE.Mesh | null;
  ring: THREE.Mesh;
  base: THREE.Mesh;
  label: THREE.Sprite | null;
  labelKey: string;
  target: THREE.Vector3;
  mixer: THREE.AnimationMixer | null;
  height: number;
}

const TEX_LOADER = new THREE.TextureLoader();
TEX_LOADER.setCrossOrigin('anonymous');

/** Cache des modeles charges (partage entre jetons d'un meme modele). */
const modelCache = new Map<string, Promise<LoadedModel>>();
function cachedModel(url: string, ext: Parameters<typeof loadModel>[1]): Promise<LoadedModel> {
  let p = modelCache.get(url);
  if (!p) {
    p = loadModel(url, ext);
    p.catch(() => modelCache.delete(url));
    modelCache.set(url, p);
  }
  return p;
}

function hex(c: string, fallback = PALETTE.vellum): THREE.Color {
  try {
    return new THREE.Color(c);
  } catch {
    return new THREE.Color(fallback);
  }
}

/** Pastille avec initiale pour un jeton sans image. */
function initialTexture(name: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(64, 64, 60, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = '#0a0f0e';
    g.stroke();
    g.fillStyle = '#ebe2cd';
    g.font = '600 64px Fraunces, Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText((name.trim()[0] ?? '?').toUpperCase(), 64, 70);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelSprite(text: string, hidden: boolean): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '500 28px "Instrument Sans", system-ui, sans-serif';
  let w = 200;
  if (g) {
    g.font = font;
    w = Math.ceil(g.measureText(text).width) + 28;
  }
  c.width = w;
  c.height = 44;
  if (g) {
    g.font = font;
    g.fillStyle = 'rgba(10,15,14,0.82)';
    g.fillRect(0, 0, w, 44);
    g.fillStyle = hidden ? '#8ea6e6' : '#e2b65c';
    g.fillRect(0, 40, w, 4);
    g.fillStyle = '#ebe2cd';
    g.textBaseline = 'middle';
    g.fillText(text, 14, 22);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 10;
  const h = 0.32;
  s.scale.set((h * w) / 44, h, 1);
  return s;
}

export class Table3D {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene3 = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.05, 2000);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xffe7c2, 2.2);
  private readonly world = new THREE.Group();
  private readonly ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: 0x1b2422, roughness: 0.95 }),
  );
  /** Brouillard projete du dessus sur le sol et le decor (shader). */
  private readonly fogUniforms = {
    uObFogMap: { value: null as THREE.Texture | null },
    uObFogSize: { value: new THREE.Vector2(1, 1) },
    uObFogOn: { value: 0 },
  };
  private readonly cursor = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.46, 32),
    new THREE.MeshBasicMaterial({
      color: PALETTE.ochre,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      side: THREE.DoubleSide,
    }),
  );
  private grid: THREE.LineSegments | null = null;
  private decor: THREE.Object3D | null = null;
  private decorKey = '';
  private mapKey = '';
  private mapTexture: THREE.Texture | null = null;
  private video: HTMLVideoElement | null = null;
  private fogTexture: THREE.CanvasTexture | null = null;
  private sceneData: WithId<Scene> | null = null;
  private readonly nodes = new Map<string, TokenNode>();
  private view: TokenView = {
    isGM: false,
    uid: '',
    selectedId: null,
    turnTokenId: null,
    visible: () => true,
  };
  private readonly ro: ResizeObserver;
  private readonly clock = new THREE.Timer();
  private readonly raycaster = new THREE.Raycaster();
  private down: { x: number; y: number } | null = null;
  private framed = '';
  private destroyed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: Table3DHandlers,
  ) {
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.className = 'block h-full w-full touch-none';
    r.domElement.setAttribute('aria-label', 'Vue 3D de la scène');
    r.domElement.setAttribute('role', 'img');
    r.domElement.tabIndex = -1;
    host.appendChild(r.domElement);
    this.renderer = r;

    const s = this.scene3;
    s.background = new THREE.Color(PALETTE.night);
    s.add(new THREE.HemisphereLight(0xfff1d6, 0x14201d, 1.25));
    this.sun.position.set(-20, 40, 25);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    s.add(this.sun, this.sun.target);
    const rim = new THREE.DirectionalLight(PALETTE.verdigris, 0.5);
    rim.position.set(30, 18, -30);
    s.add(rim);

    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.name = 'ground';
    this.patchFog(this.ground.material as THREE.Material);
    this.cursor.rotation.x = -Math.PI / 2;
    this.cursor.renderOrder = 8;
    this.cursor.visible = false;
    this.world.add(this.ground, this.cursor);
    s.add(this.world);

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = (85 * Math.PI) / 180;
    this.controls.minDistance = 1.5;
    this.controls.screenSpacePanning = false;

    r.domElement.addEventListener('pointerdown', this.onDown);
    r.domElement.addEventListener('pointerup', this.onUp);
    r.domElement.addEventListener('pointermove', this.onHover);
    r.domElement.addEventListener('pointerleave', this.onLeave);
    r.domElement.addEventListener('dblclick', this.onDouble);
    r.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    r.setAnimationLoop(() => this.frame());
  }

  destroy() {
    this.destroyed = true;
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.controls.dispose();
    for (const n of this.nodes.values()) this.dropNode(n);
    this.nodes.clear();
    if (this.decor) disposeObject(this.decor);
    this.mapTexture?.dispose();
    this.fogTexture?.dispose();
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
    }
    this.grid?.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ======================= Scene =======================

  private get gs(): number {
    return this.sceneData?.grid.size || 70;
  }

  setScene(scene: WithId<Scene>) {
    const prev = this.sceneData;
    this.sceneData = scene;
    const gs = this.gs;
    const W = scene.width / gs;
    const H = scene.height / gs;
    (this.scene3.background as THREE.Color).copy(hex(scene.bgColor, PALETTE.night)).multiplyScalar(0.6);

    // Sol : la carte 2D en texture
    this.ground.scale.set(W, H, 1);
    this.ground.position.set(W / 2, 0, H / 2);
    this.fogUniforms.uObFogSize.value.set(W, H);
    const mapKey = `${scene.background?.url ?? ''}|${scene.background?.kind ?? ''}`;
    if (mapKey !== this.mapKey) {
      this.mapKey = mapKey;
      this.setMap(scene);
    }
    const mat = this.ground.material as THREE.MeshStandardMaterial;
    if (!scene.background) mat.color.copy(hex(scene.bgColor, 0x1b2422));
    this.ground.visible = !scene.decor || scene.decor.showMap;

    // Grille
    if (
      !prev ||
      prev.grid !== scene.grid ||
      JSON.stringify(prev.grid) !== JSON.stringify(scene.grid) ||
      prev.width !== scene.width ||
      prev.height !== scene.height
    )
      this.buildGrid(scene);
    if (this.grid) this.grid.visible = this.ground.visible || !scene.decor;

    // Decor 3D
    const d = scene.decor ?? null;
    const decorKey = d ? `${d.url}|${d.width}|${d.rotation}|${d.x}|${d.y}|${gs}` : '';
    if (decorKey !== this.decorKey) {
      this.decorKey = decorKey;
      this.setDecor(scene);
    }

    // Ombres : la camera du soleil couvre la scene
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    const half = Math.max(W, H) * 0.75;
    sc.left = -half;
    sc.right = half;
    sc.top = half;
    sc.bottom = -half;
    sc.far = half * 6;
    sc.updateProjectionMatrix();
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.sun.position.set(W / 2 - half * 0.6, half * 1.6, H / 2 + half * 0.8);

    if (this.framed !== scene.id) {
      this.framed = scene.id;
      this.recenter();
    }
    for (const n of this.nodes.values()) this.placeNode(n, true);
  }

  private setMap(scene: WithId<Scene>) {
    const mat = this.ground.material as THREE.MeshStandardMaterial;
    this.mapTexture?.dispose();
    this.mapTexture = null;
    if (this.video) {
      this.video.pause();
      this.video = null;
    }
    mat.map = null;
    mat.color.set(0xffffff);
    mat.needsUpdate = true;
    const bg = scene.background;
    if (!bg) return;
    if (bg.kind === 'video') {
      const v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.src = bg.url;
      void v.play().catch(() => undefined);
      this.video = v;
      const t = new THREE.VideoTexture(v);
      t.colorSpace = THREE.SRGBColorSpace;
      this.mapTexture = t;
      mat.map = t;
      mat.needsUpdate = true;
      return;
    }
    const url = bg.url;
    TEX_LOADER.load(url, (t) => {
      if (this.destroyed || this.sceneData?.background?.url !== url) {
        t.dispose();
        return;
      }
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.mapTexture = t;
      mat.map = t;
      mat.needsUpdate = true;
    });
  }

  private buildGrid(scene: WithId<Scene>) {
    if (this.grid) {
      this.world.remove(this.grid);
      this.grid.geometry.dispose();
      (this.grid.material as THREE.Material).dispose();
      this.grid = null;
    }
    const g = scene.grid;
    if (g.type !== 'square' || g.size <= 0 || g.opacity <= 0) return;
    const gs = g.size;
    const W = scene.width / gs;
    const H = scene.height / gs;
    const ox = (((g.offsetX % gs) + gs) % gs) / gs;
    const oy = (((g.offsetY % gs) + gs) % gs) / gs;
    const pts: number[] = [];
    for (let x = ox; x <= W + 1e-6; x += 1) pts.push(x, 0.012, 0, x, 0.012, H);
    for (let z = oy; z <= H + 1e-6; z += 1) pts.push(0, 0.012, z, W, 0.012, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: hex(g.color),
      transparent: true,
      opacity: Math.min(1, g.opacity * 1.2),
      depthWrite: false,
    });
    this.patchFog(mat);
    this.grid = new THREE.LineSegments(geo, mat);
    this.grid.renderOrder = 2;
    this.world.add(this.grid);
  }

  private setDecor(scene: WithId<Scene>) {
    if (this.decor) {
      this.world.remove(this.decor);
      disposeObject(this.decor);
      this.decor = null;
    }
    const d = scene.decor;
    if (!d) return;
    const key = this.decorKey;
    loadModel(d.url, d.ext)
      .then((m) => {
        if (this.destroyed || key !== this.decorKey) {
          disposeObject(m.root);
          return;
        }
        const box = new THREE.Box3().setFromObject(m.root);
        const size = box.getSize(new THREE.Vector3());
        m.root.scale.setScalar(footprintScale(size.x, size.z, d.width));
        m.root.rotation.y = (-d.rotation * Math.PI) / 180;
        const p = sceneToWorld(d.x, d.y, this.gs);
        m.root.position.set(p.x, 0, p.z);
        m.root.name = 'decor';
        m.root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
            this.patchFog(mat);
        });
        this.decor = m.root;
        this.world.add(m.root);
      })
      .catch((e: unknown) => console.warn('[3d] decor illisible', e));
  }

  /** Brouillard du joueur (image alpha a l'echelle de la scene, 0 = visible). */
  setFog(canvas: HTMLCanvasElement | null) {
    const u = this.fogUniforms;
    this.fogTexture?.dispose();
    this.fogTexture = null;
    if (!canvas) {
      u.uObFogOn.value = 0;
      u.uObFogMap.value = null;
      return;
    }
    this.fogTexture = new THREE.CanvasTexture(canvas);
    this.fogTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.fogTexture.wrapT = THREE.ClampToEdgeWrapping;
    u.uObFogMap.value = this.fogTexture;
    u.uObFogOn.value = 1;
  }

  /** Assombrit un materiau selon le brouillard (projection verticale, coordonnees monde). */
  private patchFog(mat: THREE.Material) {
    if (mat.userData.obFog) return;
    mat.userData.obFog = true;
    const u = this.fogUniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = `varying vec3 vObFog;\n${shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vObFog = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )}`;
      shader.fragmentShader = `uniform sampler2D uObFogMap;\nuniform vec2 uObFogSize;\nuniform float uObFogOn;\nvarying vec3 vObFog;\n${shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n  if (uObFogOn > 0.5) {\n    float obA = texture2D(uObFogMap, vec2(vObFog.x / uObFogSize.x, 1.0 - vObFog.z / uObFogSize.y)).a;\n    gl_FragColor.rgb *= 1.0 - obA;\n  }',
      )}`;
    };
    mat.customProgramCacheKey = () => 'ob-fog';
    mat.needsUpdate = true;
  }

  // ======================= Jetons =======================

  setTokens(tokens: WithId<Token>[], view: TokenView) {
    this.view = view;
    const seen = new Set<string>();
    for (const t of tokens) {
      seen.add(t.id);
      let n = this.nodes.get(t.id);
      if (!n) {
        n = this.makeNode(t);
        this.nodes.set(t.id, n);
        this.world.add(n.group);
        this.placeNode(n, true);
      } else {
        n.data = t;
      }
      this.refreshNode(n);
      this.placeNode(n, false);
    }
    for (const [id, n] of this.nodes) {
      if (seen.has(id)) continue;
      this.dropNode(n);
      this.nodes.delete(id);
    }
  }

  private makeNode(t: WithId<Token>): TokenNode {
    const group = new THREE.Group();
    group.name = `token:${t.id}`;
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.08, 40),
      new THREE.MeshStandardMaterial({ color: hex(t.color), roughness: 0.5, metalness: 0.2 }),
    );
    base.position.y = 0.04;
    base.castShadow = true;
    base.receiveShadow = true;
    base.userData.tokenId = t.id;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.58, 48),
      new THREE.MeshBasicMaterial({ color: PALETTE.ochre, side: THREE.DoubleSide, transparent: true }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.visible = false;
    group.add(base, ring);
    return {
      id: t.id,
      data: t,
      group,
      figure: null,
      figureKey: '',
      billboard: null,
      ring,
      base,
      label: null,
      labelKey: '',
      target: new THREE.Vector3(),
      mixer: null,
      height: 1,
    };
  }

  private dropNode(n: TokenNode) {
    this.world.remove(n.group);
    n.mixer?.stopAllAction();
    n.base.geometry.dispose();
    (n.base.material as THREE.Material).dispose();
    n.ring.geometry.dispose();
    (n.ring.material as THREE.Material).dispose();
    if (n.billboard) disposeObject(n.billboard);
    if (n.label) {
      (n.label.material as THREE.SpriteMaterial).map?.dispose();
      n.label.material.dispose();
    }
  }

  private refreshNode(n: TokenNode) {
    const t = n.data;
    const v = this.view;
    const size = t.size || 1;
    n.base.scale.set(size, 1, size);
    n.ring.scale.set(size, size, 1);
    (n.base.material as THREE.MeshStandardMaterial).color.copy(hex(t.color));

    // Figurine : modele 3D ou silhouette (image du jeton)
    const figureKey = t.model
      ? `m|${t.model.url}|${t.model.scale}|${size}`
      : `b|${t.imageUrl ?? ''}|${t.name}|${t.color}|${size}`;
    if (figureKey !== n.figureKey) {
      n.figureKey = figureKey;
      this.setFigure(n);
    }
    if (n.figure && t.model) n.figure.rotation.y = (-(t.rotation || 0) * Math.PI) / 180;

    // Anneau : selection (cire) ou tour de combat (ocre)
    const selected = v.selectedId === t.id;
    const turn = v.turnTokenId === t.id;
    n.ring.visible = selected || turn;
    (n.ring.material as THREE.MeshBasicMaterial).color.set(selected ? PALETTE.wax : PALETTE.ochre);

    // Etiquette
    const showLabel = v.isGM || t.showName || t.ownerIds.includes(v.uid);
    const labelKey = showLabel ? `${t.name}|${t.hidden}` : '';
    if (labelKey !== n.labelKey) {
      n.labelKey = labelKey;
      if (n.label) {
        n.group.remove(n.label);
        (n.label.material as THREE.SpriteMaterial).map?.dispose();
        n.label.material.dispose();
        n.label = null;
      }
      if (labelKey && t.name) {
        n.label = labelSprite(t.hidden ? `${t.name} (caché)` : t.name, t.hidden);
        n.group.add(n.label);
      }
    }
    if (n.label) n.label.position.y = n.height + 0.35;

    const own = t.ownerIds.includes(v.uid);
    n.group.visible = v.isGM || own || v.visible(t.id);
  }

  private setFigure(n: TokenNode) {
    if (n.figure) {
      n.group.remove(n.figure);
      n.mixer?.stopAllAction();
      n.mixer = null;
      n.figure = null;
    }
    if (n.billboard) {
      n.group.remove(n.billboard);
      disposeObject(n.billboard);
      n.billboard = null;
    }
    const t = n.data;
    const size = t.size || 1;
    const key = n.figureKey;
    if (t.model) {
      n.height = size;
      const scale = size * t.model.scale;
      cachedModel(t.model.url, t.model.ext)
        .then((m) => {
          if (this.destroyed || n.figureKey !== key || !this.nodes.has(n.id)) return;
          const fig = cloneSkinned(m.root);
          fig.scale.setScalar(scale);
          fig.position.y = 0.08;
          fig.rotation.y = (-(n.data.rotation || 0) * Math.PI) / 180;
          fig.traverse((o) => {
            o.userData.tokenId = n.id;
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) mesh.castShadow = true;
          });
          n.figure = fig;
          n.height = new THREE.Box3().setFromObject(fig).getSize(new THREE.Vector3()).y + 0.1;
          if (n.label) n.label.position.y = n.height + 0.35;
          const clip = m.animations[0];
          if (clip) {
            n.mixer = new THREE.AnimationMixer(fig);
            n.mixer.clipAction(clip).play();
          }
          n.group.add(fig);
        })
        .catch((e: unknown) => console.warn('[3d] figurine illisible', e));
      return;
    }
    // Silhouette verticale qui fait face a la camera
    const w = size * 0.9;
    const mat = new THREE.MeshStandardMaterial({
      transparent: true,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
      roughness: 0.8,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w), mat);
    plane.position.y = 0.08 + w / 2;
    plane.castShadow = true;
    plane.userData.tokenId = n.id;
    plane.userData.billboard = true;
    n.billboard = plane;
    n.height = w + 0.08;
    n.group.add(plane);
    if (t.imageUrl) {
      const url = t.imageUrl;
      TEX_LOADER.load(
        url,
        (tex) => {
          if (n.billboard !== plane) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          mat.map = tex;
          mat.needsUpdate = true;
        },
        undefined,
        () => {
          mat.map = initialTexture(t.name, t.color);
          mat.needsUpdate = true;
        },
      );
    } else {
      mat.map = initialTexture(t.name, t.color);
      mat.needsUpdate = true;
    }
  }

  private placeNode(n: TokenNode, snap: boolean) {
    const p = sceneToWorld(n.data.x, n.data.y, this.gs, n.data.elevation ?? 0);
    n.target.set(p.x, p.y, p.z);
    if (snap) n.group.position.copy(n.target);
  }

  // ======================= Camera =======================

  /** Recadre la scene (ou un jeton) en vue inclinee ; `top` : vue de dessus. */
  recenter(opts: { tokenId?: string | null; top?: boolean } = {}) {
    const s = this.sceneData;
    if (!s) return;
    const gs = this.gs;
    const n = opts.tokenId ? this.nodes.get(opts.tokenId) : null;
    const target = n ? n.target.clone() : new THREE.Vector3(s.width / gs / 2, 0, s.height / gs / 2);
    const span = n ? 12 : Math.max(s.width, s.height) / gs;
    const dist = frameDistance(span, this.camera.fov);
    const pos = orbitPosition(target, dist, opts.top ? 0.001 : (55 * Math.PI) / 180, 0);
    this.camera.position.set(pos.x, pos.y, pos.z);
    this.controls.target.copy(target);
    this.camera.near = Math.max(0.05, dist / 500);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = dist * 4;
    this.controls.update();
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ======================= Boucle =======================

  private frame() {
    this.clock.update();
    const dt = Math.min(0.1, this.clock.getDelta());
    const k = 1 - Math.exp(-dt * 12);
    const camPos = this.camera.position;
    for (const n of this.nodes.values()) {
      n.group.position.lerp(n.target, k);
      n.mixer?.update(dt);
      if (n.billboard) {
        const dx = camPos.x - n.group.position.x;
        const dz = camPos.z - n.group.position.z;
        n.billboard.rotation.y = Math.atan2(dx, dz);
      }
    }
    if (this.mapTexture instanceof THREE.VideoTexture) this.mapTexture.needsUpdate = true;
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  // ======================= Interaction =======================

  private ndc(e: PointerEvent | MouseEvent): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
  }

  /** Jeton sous le pointeur. */
  private pickToken(e: PointerEvent | MouseEvent): string | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const targets = [...this.nodes.values()].filter((n) => n.group.visible).map((n) => n.group);
    for (const hit of this.raycaster.intersectObjects(targets, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.tokenId) o = o.parent;
      if (o?.userData.tokenId) return o.userData.tokenId as string;
    }
    return null;
  }

  /** Point du sol / du decor sous le pointeur (monde). */
  private pickGround(e: PointerEvent | MouseEvent): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    if (this.decor) {
      const hit = this.raycaster.intersectObject(this.decor, true)[0];
      if (hit) return hit.point;
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p) ? p : null;
  }

  /** Case visee : pixels de scene aimantes + altitude. */
  private cellAt(e: PointerEvent | MouseEvent, tokenSize: number) {
    const s = this.sceneData;
    const p = this.pickGround(e);
    if (!s || !p) return null;
    const gs = this.gs;
    const px = { x: p.x * gs, y: p.z * gs };
    if (px.x < 0 || px.y < 0 || px.x > s.width || px.y > s.height) return null;
    const q = snapToGrid(s.grid, px, tokenSize);
    return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10, elevation: snapElevation(p.y) };
  }

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY };
  };

  private onUp = (e: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (!d || e.button !== 0 || !isClick(e.clientX - d.x, e.clientY - d.y)) return;
    const id = this.pickToken(e);
    if (id) {
      this.handlers.onSelect(id);
      return;
    }
    const sel = this.view.selectedId;
    const n = sel ? this.nodes.get(sel) : null;
    if (n && this.handlers.canMove(n.id)) {
      const c = this.cellAt(e, n.data.size);
      if (c) {
        this.handlers.onMove(n.id, c.x, c.y, c.elevation);
        return;
      }
    }
    this.handlers.onSelect(null);
  };

  private onHover = (e: PointerEvent) => {
    if (this.down) return;
    const over = this.pickToken(e);
    this.renderer.domElement.style.cursor = over ? 'pointer' : '';
    const sel = this.view.selectedId;
    const n = sel ? this.nodes.get(sel) : null;
    if (over || !n || !this.handlers.canMove(n.id)) {
      this.cursor.visible = false;
      return;
    }
    const c = this.cellAt(e, n.data.size);
    if (!c) {
      this.cursor.visible = false;
      return;
    }
    const p = sceneToWorld(c.x, c.y, this.gs, c.elevation);
    this.cursor.position.set(p.x, p.y + 0.05, p.z);
    this.cursor.scale.setScalar(n.data.size || 1);
    this.cursor.visible = true;
  };

  private onLeave = () => {
    this.cursor.visible = false;
  };

  private onDouble = (e: MouseEvent) => {
    const id = this.pickToken(e);
    if (id) this.handlers.onOpen(id);
  };

  /** Position ecran d'un jeton (tests, bulles). */
  screenPosition(id: string): { x: number; y: number } | null {
    const n = this.nodes.get(id);
    if (!n) return null;
    const v = n.group.position.clone();
    v.y += 0.3;
    v.project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** Position ecran d'un point de scene (pixels de scene, altitude en cases). */
  screenOf(x: number, y: number, elevation = 0): { x: number; y: number } {
    const p = sceneToWorld(x, y, this.gs, elevation);
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** Etat pour les tests e2e. */
  debug() {
    return {
      tokens: [...this.nodes.values()].map((n) => ({
        id: n.id,
        visible: n.group.visible,
        model: !!n.figure,
        pos: n.group.position.toArray(),
      })),
      decor: !!this.decor,
      map: !!this.mapTexture,
      fog: this.fogUniforms.uObFogOn.value > 0.5,
    };
  }
}
