import type { Asset, TokenLayer, WithId } from '@onlineboard/shared';
import { Eye, EyeOff, Search, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAssets } from '@/features/assets/hooks';
import { useUploads } from '@/features/assets/uploadStore';
import { useCurrentUser } from '@/features/auth/store';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Input } from '@/ui/Field';
import { createToken, deleteToken, updateToken } from './api';
import { ASSET_TOKEN_DRAG, type AssetDragPayload } from './BoardCanvas';
import { useTable } from './TableContext';

export interface TokenPlacement {
  layer: TokenLayer;
  hidden: boolean;
}

/** Ajoute un jeton depuis un asset, a une position du plateau (alignee sur la grille). */
export async function placeAssetToken(
  cid: string,
  sceneId: string,
  payload: AssetDragPayload,
  pos: { x: number; y: number },
  placement: TokenPlacement,
): Promise<string> {
  return createToken(cid, sceneId, {
    name: payload.name.replace(/\.[^.]+$/, '').slice(0, 80),
    imageUrl: payload.url,
    assetId: payload.assetId,
    x: Math.round(pos.x * 10) / 10,
    y: Math.round(pos.y * 10) / 10,
    layer: placement.layer,
    hidden: placement.hidden,
    showName: placement.layer === 'token',
  });
}

export function TokensPanel({
  placement,
  setPlacement,
}: {
  placement: TokenPlacement;
  setPlacement: (p: TokenPlacement) => void;
}) {
  const { cid, sceneId, tokens, engine, selectedId, setSelectedId } = useTable();
  const user = useCurrentUser();
  const { data: assets } = useAssets(cid);
  const enqueue = useUploads((s) => s.enqueue);
  const [q, setQ] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const images = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (assets ?? [])
      .filter(
        (a) =>
          a.kind === 'image' &&
          (!query || a.name.toLowerCase().includes(query) || a.tags.some((t) => t.includes(query))),
      )
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  }, [assets, q]);

  async function addAtCenter(a: WithId<Asset>) {
    if (!sceneId || !engine) return;
    const cam = engine.getCamera();
    const pos = engine.snap({ x: cam.x, y: cam.y }, 1);
    try {
      const id = await placeAssetToken(
        cid,
        sceneId,
        { assetId: a.id, url: a.url, name: a.name },
        pos,
        placement,
      );
      setSelectedId(id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (!sceneId) return <p className="p-6 text-center text-sm text-vellum-400">Choisis d’abord une scène.</p>;

  return (
    <div className="flex flex-col gap-5 p-4">
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="label-mono text-wax-400">Ajouter</p>
          <div className="flex text-[11px]">
            {(
              [
                ['token', 'Jeton'],
                ['object', 'Objet'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPlacement({ ...placement, layer: k })}
                className={cn(
                  'px-2 py-1 font-mono uppercase',
                  placement.layer === k
                    ? 'bg-wax-600 text-vellum-50'
                    : 'bg-night-800 text-vellum-400 hover:text-vellum-100',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-vellum-300">
          <input
            type="checkbox"
            className="accent-wax-500"
            checked={placement.hidden}
            onChange={(e) => setPlacement({ ...placement, hidden: e.target.checked })}
          />
          Ajouter masqué aux joueurs
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-vellum-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Chercher une image…"
            className="h-9 pl-8 text-sm"
          />
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex aspect-square flex-col items-center justify-center gap-1 border border-dashed border-night-600 text-vellum-400 hover:border-wax-400 hover:text-vellum-100"
            title="Importer des images"
          >
            <Upload className="h-4 w-4" />
            <span className="font-mono text-[9px] uppercase">Importer</span>
          </button>
          {images.map((a) => (
            <button
              type="button"
              key={a.id}
              draggable
              onDragStart={(e) => {
                const payload: AssetDragPayload = { assetId: a.id, url: a.url, name: a.name };
                e.dataTransfer.setData(ASSET_TOKEN_DRAG, JSON.stringify(payload));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => addAtCenter(a)}
              title={`${a.name} — glisse sur la carte ou clique pour l’ajouter au centre`}
              className="group relative aspect-square cursor-grab overflow-hidden bg-night-800 hover:outline hover:outline-1 hover:outline-wax-400"
            >
              <img
                src={a.thumbUrl ?? a.url}
                alt={a.name}
                className="h-full w-full object-cover"
                loading="lazy"
                draggable={false}
              />
            </button>
          ))}
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept="image/*"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            const { rejected } = enqueue({
              cid,
              uid: user.uid,
              files,
              folderId: null,
              remainingQuota: Number.POSITIVE_INFINITY,
            });
            if (rejected.length) toast.error(rejected.join('\n'));
            e.target.value = '';
          }}
        />
        <p className="text-[11px] text-vellum-400">
          Glisse une image sur la carte, ou clique pour la poser au centre.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <p className="label-mono text-wax-400">Sur la scène ({tokens.length})</p>
        {tokens.length === 0 && <p className="text-xs text-vellum-400">Aucun jeton pour l’instant.</p>}
        <ul className="flex flex-col">
          {tokens.map((t) => (
            <li
              key={t.id}
              className={cn(
                'flex items-center gap-2 px-2 py-1.5',
                selectedId === t.id
                  ? 'bg-night-800 shadow-[inset_2px_0_0_var(--color-wax-400)]'
                  : 'hover:bg-night-850',
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedId(t.id);
                  engine?.select(t.id);
                  engine?.centerOn(t.x, t.y);
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="hex h-7 w-7 shrink-0 overflow-hidden" style={{ background: t.color }}>
                  {t.imageUrl && (
                    <img src={t.imageUrl} alt="" className="hex h-full w-full scale-90 object-cover" />
                  )}
                </span>
                <span
                  className={cn('truncate text-sm', t.hidden ? 'text-vellum-400 italic' : 'text-vellum-100')}
                >
                  {t.name || 'Sans nom'}
                </span>
                {t.layer === 'object' && (
                  <span className="font-mono text-[9px] text-vellum-400 uppercase">objet</span>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateToken(cid, sceneId, t.id, { hidden: !t.hidden }).catch((e) =>
                    toast.error(errorMessage(e)),
                  )
                }
                className="p-1 text-vellum-400 hover:text-vellum-100"
                aria-label={t.hidden ? 'Montrer aux joueurs' : 'Masquer aux joueurs'}
                title={t.hidden ? 'Montrer aux joueurs' : 'Masquer aux joueurs'}
              >
                {t.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => deleteToken(cid, sceneId, t.id).catch((e) => toast.error(errorMessage(e)))}
                className="p-1 text-vellum-400 hover:text-crimson-500"
                aria-label="Supprimer le jeton"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
