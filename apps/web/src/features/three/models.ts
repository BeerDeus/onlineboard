import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export const MODEL_EXTS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const;
export type ModelExt = (typeof MODEL_EXTS)[number];

/** Couleurs de la table de cartographe. */
export const PALETTE = {
  vellum: 0xebe2cd,
  ochre: 0xe2b65c,
  night: 0x0a0f0e,
  verdigris: 0x5cc0a8,
  wax: 0xdc4f2f,
};

export function modelExt(nameOrUrl: string): ModelExt | null {
  const clean = nameOrUrl.split('?')[0]?.split('#')[0] ?? '';
  const ext = decodeURIComponent(clean).split('.').pop()?.toLowerCase() ?? '';
  return (MODEL_EXTS as readonly string[]).includes(ext) ? (ext as ModelExt) : null;
}

export interface ModelInfo {
  triangles: number;
  meshes: number;
  /** Dimensions d'origine (unites du fichier). */
  size: [number, number, number];
  animations: number;
}

export interface LoadedModel {
  /** Groupe normalise : centre en x/z, pose sur y = 0, plus grande dimension = 1. */
  root: THREE.Group;
  info: ModelInfo;
  animations: THREE.AnimationClip[];
}

const fallbackMaterial = () =>
  new THREE.MeshStandardMaterial({ color: PALETTE.vellum, roughness: 0.75, metalness: 0.05 });

async function parse(
  data: ArrayBuffer,
  ext: ModelExt,
): Promise<{ obj: THREE.Object3D; animations: THREE.AnimationClip[] }> {
  switch (ext) {
    case 'glb':
    case 'gltf': {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(data, '');
      return { obj: gltf.scene, animations: gltf.animations };
    }
    case 'obj': {
      const obj = new OBJLoader().parse(new TextDecoder().decode(data));
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = fallbackMaterial();
      });
      return { obj, animations: [] };
    }
    case 'fbx': {
      const obj = new FBXLoader().parse(data, '');
      return { obj, animations: obj.animations ?? [] };
    }
    case 'stl': {
      const geo = new STLLoader().parse(data);
      geo.computeVertexNormals();
      const mat = geo.hasAttribute('color')
        ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
        : new THREE.MeshStandardMaterial({ color: PALETTE.ochre, roughness: 0.6, metalness: 0.1 });
      const mesh = new THREE.Mesh(geo, mat);
      // STL : axe Z vers le haut le plus souvent.
      mesh.rotation.x = -Math.PI / 2;
      return { obj: mesh, animations: [] };
    }
  }
}

/** Charge un modele (URL ou donnees locales) et le normalise. */
export async function loadModel(src: string | Blob | ArrayBuffer, ext: ModelExt): Promise<LoadedModel> {
  let data: ArrayBuffer;
  if (typeof src === 'string') {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Modèle introuvable (${res.status})`);
    data = await res.arrayBuffer();
  } else if (src instanceof Blob) {
    data = await src.arrayBuffer();
  } else {
    data = src;
  }
  const { obj, animations } = await parse(data, ext);
  obj.updateMatrixWorld(true);

  let triangles = 0;
  let meshes = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    meshes++;
    m.castShadow = true;
    m.receiveShadow = true;
    const g = m.geometry;
    triangles += (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;
  });
  if (meshes === 0) throw new Error('Aucune géométrie dans ce fichier');

  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const max = Math.max(size.x, size.y, size.z) || 1;
  const inner = new THREE.Group();
  inner.add(obj);
  obj.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  const root = new THREE.Group();
  root.add(inner);
  inner.scale.setScalar(1 / max);
  return {
    root,
    animations,
    info: {
      triangles: Math.round(triangles),
      meshes,
      size: [size.x, size.y, size.z],
      animations: animations.length,
    },
  };
}

/** Lumieres chaudes « lampe a huile » + contre-jour vert-de-gris. */
export function addStageLights(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x1b2422, 1.4));
  const key = new THREE.DirectionalLight(0xffe2b0, 2.4);
  key.position.set(2.5, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(PALETTE.verdigris, 1.1);
  rim.position.set(-3, 2, -2.5);
  scene.add(rim);
}

/** Place la camera pour cadrer un objet (vue de trois-quarts). */
export function frameObject(
  camera: THREE.PerspectiveCamera,
  obj: THREE.Object3D,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(obj);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  target.copy(sphere.center);
  const fov = (camera.fov * Math.PI) / 180;
  const dist = (sphere.radius / Math.sin(fov / 2)) * 1.05;
  const dir = new THREE.Vector3(0.9, 0.62, 1).normalize();
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = Math.max(0.001, dist / 100);
  camera.far = dist * 100;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  return target;
}

/** Libere geometries, materiaux et textures d'un objet. */
export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}

/** Vignette WebP d'un modele (fond transparent, vue de trois-quarts). */
export async function renderThumbnail(model: LoadedModel, side = 400): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    addStageLights(scene);
    scene.add(model.root);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    frameObject(camera, model.root);
    renderer.render(scene, camera);
    scene.remove(model.root);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** Vignette directement depuis un fichier (upload). */
export async function thumbnailFromFile(file: Blob, ext: ModelExt): Promise<Blob | null> {
  const model = await loadModel(file, ext);
  try {
    return await renderThumbnail(model);
  } finally {
    disposeObject(model.root);
  }
}
