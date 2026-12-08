import { RotateCw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Button } from '@/ui/Button';
import {
  addStageLights,
  disposeObject,
  frameObject,
  type LoadedModel,
  loadModel,
  type ModelExt,
  type ModelInfo,
  PALETTE,
  renderThumbnail,
} from './models';

/**
 * Apercu interactif d'un modele 3D (orbite, zoom, animation).
 * `onThumbnail` : propose de regenerer la vignette depuis le modele charge.
 */
export default function ModelViewer({
  url,
  ext,
  className,
  onThumbnail,
}: {
  url: string;
  ext: ModelExt;
  className?: string;
  onThumbnail?: (blob: Blob) => Promise<void>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const modelRef = useRef<LoadedModel | null>(null);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spin, setSpin] = useState(true);
  const [busy, setBusy] = useState(false);
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let alive = true;
    setInfo(null);
    setError(null);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('aria-label', 'Aperçu 3D');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.className = 'block h-full w-full';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    addStageLights(scene);
    const grid = new THREE.GridHelper(4, 16, PALETTE.ochre, 0x3a3328);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    camera.position.set(1.6, 1.1, 1.8);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.2;
    controlsRef.current = controls;
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Timer();

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    renderer.setAnimationLoop(() => {
      clock.update();
      const dt = clock.getDelta();
      mixer?.update(dt);
      controls.update();
      renderer.render(scene, camera);
    });

    loadModel(url, ext)
      .then((m) => {
        if (!alive) {
          disposeObject(m.root);
          return;
        }
        modelRef.current = m;
        scene.add(m.root);
        const target = frameObject(camera, m.root);
        controls.target.copy(target);
        controls.update();
        const first = m.animations[0];
        if (first) {
          mixer = new THREE.AnimationMixer(m.root);
          mixer.clipAction(first).play();
        }
        setInfo(m.info);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : 'Modèle illisible'));

    return () => {
      alive = false;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      controlsRef.current = null;
      if (modelRef.current) disposeObject(modelRef.current.root);
      modelRef.current = null;
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [url, ext]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.autoRotate = spin;
  }, [spin]);

  const regen = async () => {
    const m = modelRef.current;
    if (!m || !onThumbnail) return;
    setBusy(true);
    try {
      const parent = m.root.parent;
      const blob = await renderThumbnail(m);
      parent?.add(m.root);
      if (blob) await onThumbnail(blob);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`flex flex-col gap-2 ${className ?? ''}`}>
      <div
        ref={host}
        className="hatch relative h-[50vh] min-h-64 w-full bg-night-950/70"
        data-model-ready={info ? 'true' : undefined}
      >
        {!info && !error && (
          <p className="label-mono absolute inset-0 flex items-center justify-center text-vellum-400">
            Chargement du modèle…
          </p>
        )}
        {error && (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-wax-400">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-vellum-400">
        {info && (
          <span className="font-mono">
            {info.triangles.toLocaleString('fr-FR')} triangles · {info.meshes} maillage
            {info.meshes > 1 ? 's' : ''}
            {info.animations ? ` · ${info.animations} animation${info.animations > 1 ? 's' : ''}` : ''}
          </span>
        )}
        <span className="ml-auto flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCw className="h-3.5 w-3.5" />}
            onClick={() => setSpin((s) => !s)}
          >
            {spin ? 'Arrêter la rotation' : 'Faire tourner'}
          </Button>
          {onThumbnail && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Sparkles className="h-3.5 w-3.5" />}
              disabled={!info || busy}
              onClick={() => void regen()}
            >
              Régénérer la vignette
            </Button>
          )}
        </span>
      </div>
    </div>
  );
}
