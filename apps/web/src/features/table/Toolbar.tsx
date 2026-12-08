import {
  BrickWall,
  Crosshair,
  Eraser,
  Lightbulb,
  Maximize,
  MousePointer2,
  PenLine,
  Radio,
  Ruler,
  SquareDashed,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import type { Tool } from '@/board/BoardEngine';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { clearDrawings } from './api';
import { gatherPlayers } from './PlayersPanel';
import { DRAW_COLORS, useTable } from './TableContext';

function ToolButton({
  active,
  onClick,
  label,
  shortcut,
  children,
  disabled,
}: {
  active?: boolean;
  onClick: () => void;
  label: string;
  shortcut?: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'group relative flex h-11 w-11 items-center justify-center transition-colors disabled:opacity-30',
        active
          ? 'bg-wax-500 text-vellum-50 cut-sm'
          : 'text-vellum-300 hover:bg-night-800 hover:text-vellum-50',
      )}
    >
      {children}
      {shortcut && (
        <span className="absolute right-0.5 bottom-0.5 font-mono text-[8px] opacity-60">{shortcut}</span>
      )}
    </button>
  );
}

export function Toolbar() {
  const { tool, setTool, engine, scene, isGM, uid, cid, drawings, drawColor, setDrawColor, state } =
    useTable();
  const [palette, setPalette] = useState(false);
  const canDraw = isGM || !!scene?.playersCanDraw;
  const tools: Array<[Tool, string, string, ReactNode, boolean]> = [
    ['select', 'Sélection / déplacement', 'V', <MousePointer2 key="s" className="h-[18px] w-[18px]" />, true],
    ['measure', 'Mesurer', 'M', <Ruler key="m" className="h-[18px] w-[18px]" />, true],
    ['draw', 'Dessiner', 'D', <PenLine key="d" className="h-[18px] w-[18px]" />, canDraw],
    ['ping', 'Signaler (ou Alt+clic)', 'P', <Radio key="p" className="h-[18px] w-[18px]" />, true],
  ];
  if (isGM) {
    tools.push(
      ['walls', 'Murs & portes', 'W', <BrickWall key="w" className="h-[18px] w-[18px]" />, true],
      ['lights', 'Lumières', 'L', <Lightbulb key="l" className="h-[18px] w-[18px]" />, true],
      ['regions', 'Régions & pièges', 'R', <SquareDashed key="r" className="h-[18px] w-[18px]" />, true],
    );
  }
  const mine = drawings.filter((d) => d.authorId === uid);

  return (
    <aside className="relative z-10 flex w-14 shrink-0 flex-col items-center gap-1 border-r border-night-700 bg-night-900/95 py-2">
      {tools.map(([t, label, key, icon, enabled]) => (
        <ToolButton
          key={t}
          active={tool === t}
          disabled={!enabled || !scene}
          label={label}
          shortcut={key}
          onClick={() => {
            setTool(t);
            setPalette(t === 'draw');
          }}
        >
          {icon}
        </ToolButton>
      ))}

      {tool === 'draw' && palette && scene && (
        <div className="panel absolute top-24 left-16 flex w-44 flex-col gap-3 p-3 [--cut:10px] [--fill:var(--color-night-900)]">
          <p className="label-mono text-[10px]">Couleur du trait</p>
          <div className="flex flex-wrap gap-1.5">
            {DRAW_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setDrawColor(c)}
                aria-label={`Couleur ${c}`}
                className="hex flex h-7 w-7 items-center justify-center"
                style={{ background: c }}
              >
                {drawColor === c && (
                  <span className="h-2.5 w-2.5 bg-wax-500 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!mine.length}
            onClick={() => clearDrawings(cid, scene.id, mine).catch((e) => toast.error(errorMessage(e)))}
            className="flex items-center gap-2 text-xs text-vellum-300 hover:text-vellum-50 disabled:opacity-40"
          >
            <Eraser className="h-3.5 w-3.5" /> Effacer mes traits ({mine.length})
          </button>
          {isGM && (
            <button
              type="button"
              disabled={!drawings.length}
              onClick={() =>
                clearDrawings(cid, scene.id, drawings).catch((e) => toast.error(errorMessage(e)))
              }
              className="flex items-center gap-2 text-xs text-crimson-500 hover:text-crimson-500/80 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" /> Tout effacer ({drawings.length})
            </button>
          )}
        </div>
      )}

      <span className="my-2 h-px w-8 bg-night-700" />
      <ToolButton label="Zoom avant" onClick={() => engine?.zoomBy(1.25)} disabled={!scene}>
        <ZoomIn className="h-[18px] w-[18px]" />
      </ToolButton>
      <ToolButton label="Zoom arrière" onClick={() => engine?.zoomBy(0.8)} disabled={!scene}>
        <ZoomOut className="h-[18px] w-[18px]" />
      </ToolButton>
      <ToolButton
        label="Voir toute la scène"
        shortcut="F"
        onClick={() => engine?.fitScene()}
        disabled={!scene}
      >
        <Maximize className="h-[18px] w-[18px]" />
      </ToolButton>
      {isGM && (
        <ToolButton
          label="Recentrer les joueurs sur ma vue"
          disabled={!scene || scene.id !== state.activeSceneId}
          onClick={() => engine && scene && gatherPlayers(cid, scene.id, engine.getCamera())}
        >
          <Crosshair className="h-[18px] w-[18px]" />
        </ToolButton>
      )}
    </aside>
  );
}
