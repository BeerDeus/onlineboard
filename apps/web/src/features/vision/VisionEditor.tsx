import { WALL_KIND_LABELS, WALL_KINDS, type WallKind } from '@onlineboard/engine';
import type { LightDoc } from '@onlineboard/shared';
import { BrickWall, Lightbulb, Lock, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useTable } from '@/features/table/TableContext';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { deleteLight, deleteWalls, updateLight, updateWall } from './api';

const KIND_TONE: Record<WallKind, string> = {
  wall: 'bg-wax-400',
  door: 'bg-ochre-400',
  secret: 'bg-[#9a7bd0]',
  window: 'bg-lapis-400',
};

/** Panneau flottant des outils Murs et Lumieres (MJ). */
export function VisionEditor() {
  const { tool, setTool } = useTable();
  if (tool !== 'walls' && tool !== 'lights') return null;
  return (
    <section
      className="panel absolute top-3 left-3 z-20 flex w-64 flex-col gap-3 p-3 [--cut:12px] [--fill:var(--color-night-900)]"
      aria-label={tool === 'walls' ? 'Édition des murs' : 'Édition des lumières'}
    >
      <div className="flex items-center justify-between">
        <p className="label-mono flex items-center gap-1.5 text-wax-400">
          {tool === 'walls' ? <BrickWall className="h-3.5 w-3.5" /> : <Lightbulb className="h-3.5 w-3.5" />}
          {tool === 'walls' ? 'Murs & portes' : 'Lumières'}
        </p>
        <button
          type="button"
          onClick={() => setTool('select')}
          className="p-1 text-vellum-400 hover:text-vellum-50"
          aria-label="Fermer l’outil"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {tool === 'walls' ? <WallsTool /> : <LightsTool />}
    </section>
  );
}

function WallsTool() {
  const { cid, sceneId, walls, wallKind, setWallKind, selectedWall, setSelectedWall, engine } = useTable();
  const w = walls.find((x) => x.id === selectedWall);
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)));
  return (
    <>
      <div className="grid grid-cols-2 gap-1">
        {WALL_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={wallKind === k}
            onClick={() => setWallKind(k)}
            className={cn(
              'flex items-center gap-2 px-2 py-1.5 text-left text-xs transition-colors',
              wallKind === k ? 'cut-sm bg-night-700 text-vellum-50' : 'text-vellum-300 hover:bg-night-800',
            )}
          >
            <span className={cn('h-0.5 w-4', KIND_TONE[k])} />
            {WALL_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <p className="text-[11px] leading-snug text-vellum-400">
        Clic pour commencer, clic pour chaque angle ; clic au même point, clic droit ou Échap pour finir. Maj
        : sans alignement. Clic sur un mur pour le modifier.
      </p>
      {w && sceneId && (
        <div className="flex flex-col gap-2 border-t border-night-700 pt-2">
          <p className="label-mono text-[10px]">Mur sélectionné</p>
          <select
            aria-label="Type du mur sélectionné"
            value={w.kind}
            onChange={(e) =>
              run(updateWall(cid, sceneId, w.id, { kind: e.target.value as WallKind, open: false }))
            }
            className="h-8 bg-night-950/60 px-2 text-sm text-vellum-100"
          >
            {WALL_KINDS.map((k) => (
              <option key={k} value={k}>
                {WALL_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          {(w.kind === 'door' || w.kind === 'secret') && (
            <div className="flex gap-3 text-xs text-vellum-200">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={w.open}
                  onChange={(e) => run(updateWall(cid, sceneId, w.id, { open: e.target.checked }))}
                  className="accent-wax-500"
                />
                Ouverte
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={w.locked}
                  onChange={(e) => run(updateWall(cid, sceneId, w.id, { locked: e.target.checked }))}
                  className="accent-wax-500"
                />
                <Lock className="h-3 w-3" /> Verrouillée
              </label>
            </div>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={() => {
              run(deleteWalls(cid, sceneId, [w.id]));
              setSelectedWall(null);
              engine?.selectWall(null);
            }}
          >
            Supprimer (Suppr)
          </Button>
        </div>
      )}
      <p className="font-mono text-[10px] text-vellum-400">{walls.length} segment(s)</p>
    </>
  );
}

function LightsTool() {
  const { cid, sceneId, lights, selectedLight, setSelectedLight, engine } = useTable();
  const l = lights.find((x) => x.id === selectedLight);
  return (
    <>
      <p className="text-[11px] leading-snug text-vellum-400">
        Clic sur la carte pour poser une lumière. Glisse un soleil pour le déplacer, clique-le pour le régler.
      </p>
      {l && sceneId && (
        <LightForm
          key={l.id}
          light={l}
          onSave={(patch) =>
            updateLight(cid, sceneId, l.id, patch).catch((e) => toast.error(errorMessage(e)))
          }
          onDelete={() => {
            deleteLight(cid, sceneId, l.id).catch((e) => toast.error(errorMessage(e)));
            setSelectedLight(null);
            engine?.selectLight(null);
          }}
        />
      )}
      <p className="font-mono text-[10px] text-vellum-400">{lights.length} lumière(s)</p>
    </>
  );
}

function LightForm({
  light,
  onSave,
  onDelete,
}: {
  light: LightDoc;
  onSave: (p: Partial<LightDoc>) => void;
  onDelete: () => void;
}) {
  const [v, setV] = useState(light);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<LightDoc>>({});
  const save = useRef(onSave);
  save.current = onSave;
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (Object.keys(pending.current).length) save.current(pending.current);
    },
    [],
  );
  const set = (patch: Partial<LightDoc>) => {
    setV((x) => ({ ...x, ...patch }));
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const p = pending.current;
      pending.current = {};
      save.current(p);
    }, 250);
  };
  const range = (label: string, key: 'bright' | 'dim', max = 30) => (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between font-mono text-[10px] text-vellum-400">
        {label}
        <span className="text-vellum-200">{v[key]} cases</span>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        step={0.5}
        value={v[key]}
        aria-label={label}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
        className="accent-wax-500"
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-2 border-t border-night-700 pt-2">
      {range('Lumière vive', 'bright')}
      {range('Lumière faible', 'dim')}
      <label className="flex flex-col gap-1">
        <span className="flex justify-between font-mono text-[10px] text-vellum-400">
          Intensité <span className="text-vellum-200">{Math.round(v.intensity * 100)} %</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={v.intensity}
          aria-label="Intensité"
          onChange={(e) => set({ intensity: Number(e.target.value) })}
          className="accent-wax-500"
        />
      </label>
      <div className="flex items-center gap-3 text-xs text-vellum-200">
        <label className="flex items-center gap-1.5">
          <input
            type="color"
            value={v.color}
            onChange={(e) => set({ color: e.target.value })}
            aria-label="Couleur de la lumière"
            className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
          />
          Couleur
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={v.on}
            onChange={(e) => set({ on: e.target.checked })}
            className="accent-wax-500"
          />
          Allumée
        </label>
        <button
          type="button"
          onClick={onDelete}
          className="ml-auto p-1 text-vellum-400 hover:text-crimson-500"
          aria-label="Supprimer la lumière"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
