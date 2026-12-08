import { currentId } from '@onlineboard/engine';
import { Crosshair, Mountain, ScanEye } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { updateToken } from '@/features/table/api';
import { useTable } from '@/features/table/TableContext';
import { errorMessage } from '@/lib/errors';
import { Table3D } from './Table3D';

/** Vue 3D de la scene active (vue inclinee d'une carte 2D, ou decor 3D complet). */
export default function TableView3D() {
  const t = useTable();
  const { sceneId, scene, tokens, isGM, uid, engine, selectedId, combat } = t;
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Table3D | null>(null);
  const [top, setTop] = useState(false);
  const live = useRef(t);
  live.current = t;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const v = new Table3D(el, {
      onSelect: (id) => live.current.setSelectedId(id),
      canMove: (id) => {
        const L = live.current;
        const tok = L.tokens.find((x) => x.id === id);
        return !!tok && (L.isGM || (tok.ownerIds.includes(L.uid) && !tok.locked));
      },
      onMove: (id, x, y, elevation) => {
        const L = live.current;
        if (!L.sceneId) return;
        if (L.engine && !L.engine.canMoveTo(id, x, y)) {
          toast.message('Un mur barre le passage.');
          return;
        }
        updateToken(L.cid, L.sceneId, id, { x, y, elevation }).catch((e) => toast.error(errorMessage(e)));
      },
      onOpen: (id) => {
        const L = live.current;
        const tok = L.tokens.find((x) => x.id === id);
        if (tok?.actorId && (L.isGM || tok.ownerIds.includes(L.uid))) L.openSheet(tok.actorId);
      },
    });
    setView(v);
    if (import.meta.env.VITE_USE_EMULATORS === 'true')
      (window as unknown as { __table3d?: Table3D }).__table3d = v;
    return () => {
      v.destroy();
      setView(null);
    };
  }, []);

  useEffect(() => {
    if (view && scene) view.setScene(scene);
  }, [view, scene]);

  const turnTokenId = (() => {
    if (!combat.active || combat.sceneId !== sceneId) return null;
    const id = currentId(combat);
    return id ? (combat.combatants[id]?.tokenId ?? null) : null;
  })();

  // Jetons + visibilite (brouillard calcule par le plateau 2D, rafraichi a chaque recalcul)
  const [fogTick, setFogTick] = useState(0);
  useEffect(() => {
    if (!view) return;
    view.setTokens(tokens, {
      isGM,
      uid,
      selectedId,
      turnTokenId,
      visible: (id) => (engine ? engine.tokenVisible(id) : true),
    });
  }, [view, tokens, isGM, uid, selectedId, turnTokenId, engine, fogTick]);

  useEffect(() => {
    if (!view || !engine || isGM) return;
    let last = -1;
    const timer = setInterval(() => {
      if (engine.fogVersion === last) return;
      last = engine.fogVersion;
      view.setFog(engine.fogImage());
      setFogTick(last);
    }, 250);
    return () => clearInterval(timer);
  }, [view, engine, isGM]);

  const mine = tokens.find((x) => x.ownerIds.includes(uid) && x.layer === 'token');

  return (
    <div className="absolute inset-0 bg-night-950" data-view3d={view ? 'ready' : undefined}>
      <div ref={host} className="absolute inset-0" />
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-2">
        <div className="panel pointer-events-auto flex items-center gap-1 p-1">
          <button
            type="button"
            onClick={() => view?.recenter({ tokenId: selectedId ?? mine?.id ?? null, top })}
            className="flex items-center gap-1.5 px-2 py-1 text-xs text-vellum-200 hover:bg-night-700 hover:text-vellum-50"
            title="Recentrer sur le jeton sélectionné (ou le tien)"
          >
            <Crosshair className="h-3.5 w-3.5" /> Recentrer
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !top;
              setTop(next);
              view?.recenter({ top: next });
            }}
            aria-pressed={top}
            className="flex items-center gap-1.5 px-2 py-1 text-xs text-vellum-200 hover:bg-night-700 hover:text-vellum-50 aria-pressed:text-ochre-400"
          >
            {top ? <Mountain className="h-3.5 w-3.5" /> : <ScanEye className="h-3.5 w-3.5" />}
            {top ? 'Vue inclinée' : 'Vue de dessus'}
          </button>
        </div>
        <p className="label-mono hidden bg-night-950/70 px-2 py-1 text-[10px] text-vellum-400 md:block">
          Glisser : pivoter · clic droit : décaler · molette : zoom · clic sur une case : déplacer le jeton
          choisi
        </p>
      </div>
      {!scene && (
        <p className="absolute inset-0 flex items-center justify-center text-vellum-400">Aucune scène.</p>
      )}
    </div>
  );
}

export type { Table3D };
