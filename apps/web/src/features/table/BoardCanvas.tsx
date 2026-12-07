import { type DragEvent, useEffect, useRef, useState } from 'react';
import { type BoardCallbacks, BoardEngine } from '@/board/BoardEngine';
import { FullPageSpinner } from '@/ui/Spinner';

export const ASSET_TOKEN_DRAG = 'application/x-onlineboard-token-asset';
export const ACTOR_TOKEN_DRAG = 'application/x-onlineboard-actor';

export interface AssetDragPayload {
  assetId: string;
  url: string;
  name: string;
}

/**
 * Monte le moteur PixiJS dans un conteneur. Les callbacks passent par une ref :
 * le moteur est cree une seule fois et appelle toujours la derniere version.
 */
export function BoardCanvas({
  callbacks,
  onEngine,
  onDropAsset,
  onDropActor,
}: {
  callbacks: BoardCallbacks;
  onEngine: (e: BoardEngine | null) => void;
  onDropAsset?: (payload: AssetDragPayload, clientX: number, clientY: number) => void;
  onDropActor?: (actorId: string, clientX: number, clientY: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;
  const onEngineRef = useRef(onEngine);
  onEngineRef.current = onEngine;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let engine: BoardEngine | null = null;
    let disposed = false;
    const proxy: BoardCallbacks = {
      onSelect: (id) => cbRef.current.onSelect(id),
      onTokenDrag: (id, x, y) => cbRef.current.onTokenDrag(id, x, y),
      onTokenDrop: (id, x, y) => cbRef.current.onTokenDrop(id, x, y),
      onTokenDoubleClick: (id) => cbRef.current.onTokenDoubleClick?.(id),
      onCursor: (p) => cbRef.current.onCursor(p),
      onPing: (x, y) => cbRef.current.onPing(x, y),
      onDrawEnd: (pts) => cbRef.current.onDrawEnd(pts),
      onCameraChange: (c) => cbRef.current.onCameraChange?.(c),
    };
    BoardEngine.create(el, proxy)
      .then((e) => {
        if (disposed) {
          e.destroy();
          return;
        }
        engine = e;
        // Acces de test (emulateurs uniquement, retire du build de production)
        if (import.meta.env.VITE_USE_EMULATORS === 'true')
          (window as unknown as { __board: BoardEngine }).__board = e;
        setReady(true);
        onEngineRef.current(e);
      })
      .catch((e: unknown) => {
        console.error(e);
        setError('Impossible d’initialiser le plateau (WebGL indisponible ?).');
      });
    return () => {
      disposed = true;
      onEngineRef.current(null);
      engine?.destroy();
    };
  }, []);

  const accept = (e: DragEvent) =>
    (!!onDropAsset && e.dataTransfer.types.includes(ASSET_TOKEN_DRAG)) ||
    (!!onDropActor && e.dataTransfer.types.includes(ACTOR_TOKEN_DRAG));

  return (
    <div
      className="absolute inset-0"
      onDragOver={(e) => {
        if (!accept(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const actorId = e.dataTransfer.getData(ACTOR_TOKEN_DRAG);
        if (actorId && onDropActor) {
          e.preventDefault();
          onDropActor(actorId, e.clientX, e.clientY);
          return;
        }
        const raw = e.dataTransfer.getData(ASSET_TOKEN_DRAG);
        if (!raw || !onDropAsset) return;
        e.preventDefault();
        onDropAsset(JSON.parse(raw) as AssetDragPayload, e.clientX, e.clientY);
      }}
    >
      <div ref={host} className="absolute inset-0" data-testid="board" />
      {!ready && !error && (
        <div className="absolute inset-0 flex items-center justify-center">
          <FullPageSpinner label="Déroulement de la carte…" />
        </div>
      )}
      {error && (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-crimson-500">{error}</p>
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-3 border-2 border-dashed border-wax-400 bg-wax-500/5" />
      )}
    </div>
  );
}
