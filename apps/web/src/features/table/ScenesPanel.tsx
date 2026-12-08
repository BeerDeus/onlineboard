import {
  DECOR_LIMITS,
  DEFAULT_VISION,
  DISTANCE_UNITS,
  fileExtension,
  GRID_TYPE_LABELS,
  GRID_TYPES,
  type GridSettings,
  type GridType,
  MODEL_FORMATS,
  type ModelFormat,
  SCENE_LIMITS,
  type Scene,
  type SceneDecor,
  type SceneVision,
  type WithId,
} from '@onlineboard/shared';
import {
  Box,
  ChevronLeft,
  Copy,
  Eye,
  ImagePlus,
  MapPinned,
  Plus,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { ScenarioQuick } from '@/features/scenario/ScenarioQuick';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Input, Select } from '@/ui/Field';
import {
  createScene,
  deleteScene,
  duplicateScene,
  type ScenePatch,
  setActiveScene,
  updateScene,
} from './api';
import { DRAW_COLORS, useTable } from './TableContext';

const DEFAULT_SIZE = { width: 2800, height: 2000 };

/** Ecriture differee (curseurs de reglage) pour ne pas inonder Firestore. */
function useDebouncedPatch(cid: string, sid: string) {
  const pending = useRef<ScenePatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (patch: ScenePatch, immediate = false) => {
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    const flush = () => {
      const p = pending.current;
      pending.current = {};
      updateScene(cid, sid, p).catch((e) => toast.error(errorMessage(e)));
    };
    if (immediate) flush();
    else timer.current = setTimeout(flush, 250);
  };
}

function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="label-mono text-[10px]">{label}</span>
        {hint && <span className="font-mono text-[10px] text-vellum-300">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <input
      type="range"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-wax-500"
    />
  );
}

function SceneSettings({ scene, onBack }: { scene: WithId<Scene>; onBack: () => void }) {
  const { cid, setPreview } = useTable();
  // Etat local pour une reponse instantanee ; Firestore suit avec un leger delai
  const [draft, setDraft] = useState(scene);
  const [picking, setPicking] = useState(false);
  const patch = useDebouncedPatch(cid, scene.id);
  // On ne reinitialise le brouillon qu'au changement de scene (pas a chaque echo serveur)
  useEffect(() => setDraft(scene), [scene.id]);
  // Apercu instantane sur le plateau pendant le reglage
  useEffect(() => {
    setPreview(draft);
  }, [draft, setPreview]);
  useEffect(() => () => setPreview(null), [setPreview]);

  const setGrid = (g: Partial<GridSettings>) => {
    const grid = { ...draft.grid, ...g };
    setDraft({ ...draft, grid });
    patch({ grid });
  };

  return (
    <div className="flex flex-col gap-5 p-4">
      <button
        type="button"
        onClick={onBack}
        className="label-mono flex items-center gap-1 hover:text-vellum-100"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Toutes les scènes
      </button>
      <Row label="Nom">
        <Input
          value={draft.name}
          maxLength={80}
          onChange={(e) => {
            setDraft({ ...draft, name: e.target.value });
            if (e.target.value.trim()) patch({ name: e.target.value.trim() });
          }}
        />
      </Row>
      <Row label="Fond">
        <div className="flex gap-2">
          <Button size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => setPicking(true)}>
            {draft.background ? 'Changer' : 'Choisir une carte'}
          </Button>
          {draft.background && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft({ ...draft, background: null });
                patch({ background: null }, true);
              }}
            >
              Retirer
            </Button>
          )}
        </div>
      </Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label="Largeur (px)">
          <Input
            type="number"
            value={draft.width}
            min={SCENE_LIMITS.minSize}
            max={SCENE_LIMITS.maxSize}
            onChange={(e) => {
              const width = clampInt(e.target.value, SCENE_LIMITS.minSize, SCENE_LIMITS.maxSize);
              setDraft({ ...draft, width });
              patch({ width });
            }}
          />
        </Row>
        <Row label="Hauteur (px)">
          <Input
            type="number"
            value={draft.height}
            min={SCENE_LIMITS.minSize}
            max={SCENE_LIMITS.maxSize}
            onChange={(e) => {
              const height = clampInt(e.target.value, SCENE_LIMITS.minSize, SCENE_LIMITS.maxSize);
              setDraft({ ...draft, height });
              patch({ height });
            }}
          />
        </Row>
      </div>

      <div className="rule-double" />
      <p className="label-mono text-wax-400">Grille</p>
      <Row label="Type">
        <Select value={draft.grid.type} onChange={(e) => setGrid({ type: e.target.value as GridType })}>
          {GRID_TYPES.map((t) => (
            <option key={t} value={t}>
              {GRID_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </Row>
      {draft.grid.type !== 'none' && (
        <>
          <Row label="Taille de case" hint={`${draft.grid.size} px`}>
            <Slider
              label="Taille de case"
              value={draft.grid.size}
              min={SCENE_LIMITS.minCell}
              max={SCENE_LIMITS.maxCell}
              onChange={(size) => setGrid({ size })}
            />
          </Row>
          <Row label="Décalage horizontal" hint={`${draft.grid.offsetX} px`}>
            <Slider
              label="Décalage horizontal"
              value={draft.grid.offsetX}
              min={-Math.round(draft.grid.size)}
              max={Math.round(draft.grid.size)}
              onChange={(offsetX) => setGrid({ offsetX })}
            />
          </Row>
          <Row label="Décalage vertical" hint={`${draft.grid.offsetY} px`}>
            <Slider
              label="Décalage vertical"
              value={draft.grid.offsetY}
              min={-Math.round(draft.grid.size)}
              max={Math.round(draft.grid.size)}
              onChange={(offsetY) => setGrid({ offsetY })}
            />
          </Row>
          <Row label="Opacité" hint={`${Math.round(draft.grid.opacity * 100)} %`}>
            <Slider
              label="Opacité de la grille"
              value={draft.grid.opacity}
              min={0}
              max={1}
              step={0.02}
              onChange={(opacity) => setGrid({ opacity })}
            />
          </Row>
          <Row label="Couleur">
            <div className="flex gap-1.5">
              {DRAW_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setGrid({ color: c })}
                  aria-label={`Couleur ${c}`}
                  className="hex flex h-7 w-7 items-center justify-center"
                  style={{ background: c }}
                >
                  {draft.grid.color === c && (
                    <span className="h-2.5 w-2.5 bg-wax-500 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
                  )}
                </button>
              ))}
            </div>
          </Row>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Une case =">
              <Input
                type="number"
                step="0.5"
                min="0.1"
                value={draft.grid.unitPerCell}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0) setGrid({ unitPerCell: v });
                }}
              />
            </Row>
            <Row label="Unité">
              <Select
                value={draft.grid.unit}
                onChange={(e) => setGrid({ unit: e.target.value as GridSettings['unit'] })}
              >
                {DISTANCE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </Row>
          </div>
        </>
      )}

      <div className="rule-double" />
      <p className="label-mono text-wax-400">Vision & lumière</p>
      {(() => {
        const vision = draft.vision ?? null;
        const setVision = (v: Partial<SceneVision> | null, now = false) => {
          const next = v === null ? null : { ...(vision ?? { ...DEFAULT_VISION, fog: false }), ...v };
          setDraft({ ...draft, vision: next });
          patch({ vision: next }, now);
        };
        return (
          <>
            <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-vellum-200">
              Brouillard (vision des jetons)
              <input
                type="checkbox"
                checked={!!vision?.fog}
                onChange={(e) => setVision({ fog: e.target.checked }, true)}
                className="h-4 w-4 accent-wax-500"
                aria-label="Brouillard"
              />
            </label>
            <Row label="Obscurité" hint={`${Math.round((vision?.darkness ?? 0) * 100)} %`}>
              <Slider
                label="Obscurité"
                value={vision?.darkness ?? 0}
                min={0}
                max={1}
                step={0.05}
                onChange={(darkness) => setVision({ darkness })}
              />
            </Row>
            {vision?.fog && (
              <>
                <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-vellum-200">
                  Mémoriser les zones explorées
                  <input
                    type="checkbox"
                    checked={vision.explore}
                    onChange={(e) => setVision({ explore: e.target.checked }, true)}
                    className="h-4 w-4 accent-wax-500"
                  />
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setVision({ resetAt: Date.now() }, true);
                    toast.success('Exploration effacée pour tous les joueurs.');
                  }}
                >
                  Effacer l’exploration des joueurs
                </Button>
              </>
            )}
            <p className="text-[11px] text-vellum-400">
              Murs, portes et lumières : outils <span className="font-mono">W</span> et{' '}
              <span className="font-mono">L</span> de la barre de gauche. Vision et lumière d’un jeton : dans
              sa fiche de jeton.
            </p>
          </>
        );
      })()}

      <div className="rule-double" />
      <p className="label-mono text-wax-400">Décor 3D</p>
      <DecorFields
        draft={draft}
        onChange={(decor, now) => {
          setDraft({ ...draft, decor });
          patch({ decor }, now);
        }}
      />

      <div className="rule-double" />
      <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-vellum-200">
        Les joueurs peuvent dessiner
        <input
          type="checkbox"
          checked={draft.playersCanDraw}
          onChange={(e) => {
            setDraft({ ...draft, playersCanDraw: e.target.checked });
            patch({ playersCanDraw: e.target.checked }, true);
          }}
          className="h-4 w-4 accent-wax-500"
        />
      </label>

      <AssetPickerDialog
        cid={cid}
        open={picking}
        onOpenChange={setPicking}
        kinds={['image', 'video']}
        title="Carte de la scène"
        onPick={(a) => {
          const background = {
            assetId: a.id,
            url: a.url,
            kind: a.kind === 'video' ? ('video' as const) : ('image' as const),
          };
          const dims =
            a.width && a.height
              ? { width: clampInt(a.width, 200, 16384), height: clampInt(a.height, 200, 16384) }
              : {};
          setDraft({ ...draft, background, ...dims });
          patch({ background, ...dims }, true);
        }}
      />
    </div>
  );
}

/** Decor 3D d'une scene : modele, emprise en cases, rotation, position, carte dessous. */
function DecorFields({
  draft,
  onChange,
}: {
  draft: WithId<Scene>;
  onChange: (decor: SceneDecor | null, now: boolean) => void;
}) {
  const { cid } = useTable();
  const [picking, setPicking] = useState(false);
  const d = draft.decor ?? null;
  const gs = draft.grid.size || 70;
  const set = (p: Partial<SceneDecor>, now = false) => d && onChange({ ...d, ...p }, now);
  return (
    <>
      <Row label="Modèle">
        <div className="flex gap-2">
          <Button size="sm" icon={<Box className="h-4 w-4" />} onClick={() => setPicking(true)}>
            {d ? 'Changer' : 'Choisir un décor'}
          </Button>
          {d && (
            <Button size="sm" variant="ghost" onClick={() => onChange(null, true)}>
              Retirer
            </Button>
          )}
        </div>
      </Row>
      {d ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Emprise (cases)">
              <Input
                type="number"
                aria-label="Emprise du décor"
                value={d.width}
                min={DECOR_LIMITS.minWidth}
                max={DECOR_LIMITS.maxWidth}
                onChange={(e) =>
                  set({ width: clampInt(e.target.value, DECOR_LIMITS.minWidth, DECOR_LIMITS.maxWidth) })
                }
              />
            </Row>
            <Row label="Rotation">
              <Select
                aria-label="Rotation du décor"
                value={String(d.rotation)}
                onChange={(e) => set({ rotation: Number(e.target.value) }, true)}
              >
                {[0, 90, 180, 270].map((r) => (
                  <option key={r} value={r}>
                    {r}°
                  </option>
                ))}
              </Select>
            </Row>
            <Row label="Centre X (cases)">
              <Input
                type="number"
                step={0.5}
                value={Math.round((d.x / gs) * 10) / 10}
                onChange={(e) => set({ x: (Number(e.target.value) || 0) * gs })}
              />
            </Row>
            <Row label="Centre Y (cases)">
              <Input
                type="number"
                step={0.5}
                value={Math.round((d.y / gs) * 10) / 10}
                onChange={(e) => set({ y: (Number(e.target.value) || 0) * gs })}
              />
            </Row>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-vellum-200">
            Carte 2D sous le décor
            <input
              type="checkbox"
              checked={d.showMap}
              onChange={(e) => set({ showMap: e.target.checked }, true)}
              className="h-4 w-4 accent-wax-500"
            />
          </label>
        </>
      ) : (
        <p className="text-[11px] text-vellum-400">
          Un décor 3D (GLB, glTF, OBJ, FBX, STL) transforme la scène en scène 3D : elle s’ouvre en vue 3D chez
          tous, les jetons se déplacent case par case sur le décor (altitude comprise). Sans décor, le bouton
          « Vue 3D » montre la carte inclinée avec les figurines.
        </p>
      )}
      <AssetPickerDialog
        cid={cid}
        open={picking}
        onOpenChange={setPicking}
        kinds={['model']}
        title="Décor 3D de la scène"
        onPick={(a) => {
          const ext = fileExtension(a.storagePath) as ModelFormat;
          if (!(MODEL_FORMATS as readonly string[]).includes(ext)) {
            toast.error('Format de modèle non pris en charge.');
            return;
          }
          setPicking(false);
          onChange(
            {
              assetId: a.id,
              url: a.url,
              ext,
              width: d?.width ?? clampInt(Math.max(draft.width, draft.height) / gs, 1, 400),
              rotation: d?.rotation ?? 0,
              x: d?.x ?? draft.width / 2,
              y: d?.y ?? draft.height / 2,
              showMap: d?.showMap ?? !!draft.background,
            },
            true,
          );
        }}
      />
    </>
  );
}

function clampInt(v: string | number, min: number, max: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
}

export function ScenesPanel() {
  const { cid, scenes, sceneId, setSceneId, state } = useTable();
  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState<WithId<Scene> | null>(null);
  const editingScene = scenes.find((s) => s.id === editing);

  if (editingScene) return <SceneSettings scene={editingScene} onBack={() => setEditing(null)} />;

  async function create(input: Parameters<typeof createScene>[1]) {
    try {
      const id = await createScene(cid, input);
      setSceneId(id);
      if (!state.activeSceneId) await setActiveScene(cid, id);
      setEditing(id);
      toast.success('Scène créée. Ajuste la grille sur la carte.');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScenarioQuick />
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="primary"
          size="sm"
          icon={<MapPinned className="h-4 w-4" />}
          onClick={() => setPicking(true)}
        >
          Depuis une carte
        </Button>
        <Button
          size="sm"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => create({ name: 'Scène vierge', background: null, ...DEFAULT_SIZE })}
        >
          Scène vierge
        </Button>
      </div>

      {scenes.length === 0 ? (
        <p className="py-6 text-center text-sm text-vellum-400">
          Aucune scène. Importe une carte dans la bibliothèque, puis crée ta première scène.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {scenes.map((s) => {
            const isActive = state.activeSceneId === s.id;
            const isViewed = sceneId === s.id;
            return (
              <li key={s.id} className={cn('panel [--cut:10px]', isViewed && 'panel-active')}>
                <button
                  type="button"
                  onClick={() => setSceneId(s.id)}
                  className="flex w-full gap-3 p-2 text-left"
                >
                  <span className="relative h-14 w-20 shrink-0 overflow-hidden bg-night-800">
                    {s.background?.kind === 'image' && (
                      <img
                        src={s.background.url}
                        alt=""
                        className="engraved h-full w-full object-cover"
                        loading="lazy"
                      />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm text-vellum-50">{s.name}</span>
                    <span className="flex flex-wrap gap-1">
                      {isActive && (
                        <Badge tone="verdigris">
                          <Users className="h-3 w-3" /> Joueurs
                        </Badge>
                      )}
                      {isViewed && !isActive && <Badge tone="lapis">Aperçu MJ</Badge>}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-1 border-t border-night-700 px-2 py-1">
                  {!isActive && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() =>
                        setActiveScene(cid, s.id)
                          .then(() => toast.success(`Les joueurs voient « ${s.name} ».`))
                          .catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      Montrer
                    </Button>
                  )}
                  <span className="flex-1" />
                  <Button size="icon" variant="ghost" aria-label="Réglages" onClick={() => setEditing(s.id)}>
                    <Settings2 className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Dupliquer"
                    onClick={() =>
                      duplicateScene(cid, s)
                        .then(() => toast.success('Scène dupliquée.'))
                        .catch((e) => toast.error(errorMessage(e)))
                    }
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => setDeleting(s)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AssetPickerDialog
        cid={cid}
        open={picking}
        onOpenChange={setPicking}
        kinds={['image', 'video']}
        title="Carte de la nouvelle scène"
        onPick={(a) =>
          create({
            name: a.name.replace(/\.[^.]+$/, ''),
            background: { assetId: a.id, url: a.url, kind: a.kind === 'video' ? 'video' : 'image' },
            width: clampInt(a.width ?? DEFAULT_SIZE.width, 200, 16384),
            height: clampInt(a.height ?? DEFAULT_SIZE.height, 200, 16384),
          })
        }
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Supprimer « ${deleting?.name ?? ''} » ?`}
        description="Les jetons et dessins de la scène seront supprimés."
        confirmLabel="Supprimer la scène"
        danger
        onConfirm={async () => {
          if (!deleting) return;
          try {
            if (state.activeSceneId === deleting.id) await setActiveScene(cid, null);
            if (sceneId === deleting.id) setSceneId(scenes.find((x) => x.id !== deleting.id)?.id ?? null);
            await deleteScene(cid, deleting.id);
            toast.success('Scène supprimée.');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </div>
  );
}
