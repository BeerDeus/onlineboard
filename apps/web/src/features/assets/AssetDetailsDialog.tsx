import { ASSET_KIND_LABELS, type Asset, fileExtension, type WithId } from '@onlineboard/shared';
import { Copy, Download, ImagePlus, Trash2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { updateCampaign } from '@/features/campaigns/api';
import { formatBytes, formatDuration } from '@/lib/bytes';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Select } from '@/ui/Field';
import { AssetThumb } from './AssetThumb';
import { deleteAssets, setAssetThumbnail, updateAsset } from './api';
import { type Folder, flattenTree } from './folders';
import { TagInput } from './TagInput';

const ModelViewer = lazy(() => import('@/features/three/ModelViewer'));
const MODEL_EXTS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const;
type Ext = (typeof MODEL_EXTS)[number];

function Preview({ cid, asset }: { cid: string; asset: WithId<Asset> }) {
  const box = 'max-h-[55vh] w-full bg-black/40';
  switch (asset.kind) {
    case 'image':
      return <img src={asset.url} alt={asset.name} className={`${box} object-contain`} />;
    case 'video':
      // biome-ignore lint/a11y/useMediaCaption: medias d'ambiance fournis par le MJ
      return <video src={asset.url} controls className={box} preload="metadata" />;
    case 'audio':
      return (
        <div className="flex flex-col items-center gap-4 bg-night-950/60 p-8">
          <AssetThumb asset={asset} className="h-24 w-24" />
          {/* biome-ignore lint/a11y/useMediaCaption: sons d'ambiance */}
          <audio src={asset.url} controls className="w-full" preload="metadata" />
        </div>
      );
    case 'document':
      return <iframe src={asset.url} title={asset.name} className={`${box} h-[55vh]`} />;
    default: {
      const ext = fileExtension(asset.storagePath) as Ext;
      if (!MODEL_EXTS.includes(ext)) return <AssetThumb asset={asset} className="h-28 w-28" />;
      return (
        <Suspense
          fallback={<p className="label-mono p-8 text-center text-vellum-400">Ouverture de l’atelier 3D…</p>}
        >
          <ModelViewer
            url={asset.url}
            ext={ext}
            onThumbnail={(blob) =>
              setAssetThumbnail(cid, asset, blob)
                .then(() => {
                  toast.success('Vignette régénérée.');
                })
                .catch((e) => {
                  toast.error(errorMessage(e));
                })
            }
          />
        </Suspense>
      );
    }
  }
}

export function AssetDetailsDialog({
  cid,
  asset,
  folders,
  onClose,
}: {
  cid: string;
  asset: WithId<Asset> | null;
  folders: Folder[];
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setName(asset?.name ?? ''), [asset?.name]);
  if (!asset) return null;

  const save = (patch: Parameters<typeof updateAsset>[2]) =>
    updateAsset(cid, asset.id, patch).catch((e) => toast.error(errorMessage(e)));

  const info: Array<[string, string]> = [
    ['Type', `${ASSET_KIND_LABELS[asset.kind]} · ${asset.mime}`],
    ['Taille', formatBytes(asset.size)],
    ...(asset.width && asset.height
      ? [['Dimensions', `${asset.width} × ${asset.height} px`] as [string, string]]
      : []),
    ...(asset.duration ? [['Durée', formatDuration(asset.duration)] as [string, string]] : []),
    ['Ajouté le', formatDate(asset.createdAt)],
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={asset.name} size="xl">
      <div className="grid gap-6 md:grid-cols-[1fr_20rem]">
        <Preview cid={cid} asset={asset} />
        <div className="flex flex-col gap-4">
          <Field label="Nom">
            {(id) => (
              <Input
                id={id}
                value={name}
                maxLength={200}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => name.trim() && name !== asset.name && save({ name: name.trim() })}
              />
            )}
          </Field>
          <Field label="Dossier">
            {(id) => (
              <Select
                id={id}
                value={asset.folderId ?? ''}
                onChange={(e) => save({ folderId: e.target.value || null })}
              >
                <option value="">Bibliothèque (racine)</option>
                {flattenTree(folders).map(({ folder, depth }) => (
                  <option key={folder.id} value={folder.id}>
                    {`${'  '.repeat(depth)}${folder.name}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Tags">
            {() => <TagInput value={asset.tags} onChange={(tags) => save({ tags })} />}
          </Field>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            {info.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-vellum-400">{k}</dt>
                <dd className="truncate text-right text-vellum-100">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex flex-col gap-2">
            {asset.kind === 'image' && (
              <Button
                icon={<ImagePlus className="h-4 w-4" />}
                onClick={() =>
                  updateCampaign(cid, { coverUrl: asset.url })
                    .then(() => toast.success('Couverture de la campagne mise à jour.'))
                    .catch((e) => toast.error(errorMessage(e)))
                }
              >
                Utiliser comme couverture
              </Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button
                icon={<Copy className="h-4 w-4" />}
                onClick={() =>
                  navigator.clipboard.writeText(asset.url).then(() => toast.success('Lien copié.'))
                }
              >
                Copier le lien
              </Button>
              <a href={asset.url} target="_blank" rel="noreferrer" download={asset.name}>
                <Button className="w-full" icon={<Download className="h-4 w-4" />}>
                  Ouvrir
                </Button>
              </a>
            </div>
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setConfirmDelete(true)}
            >
              Supprimer
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Supprimer « ${asset.name} » ?`}
        description="Le fichier sera retiré de la bibliothèque et de tout ce qui l’utilise."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          try {
            await deleteAssets(cid, [asset]);
            toast.success('Fichier supprimé.');
            onClose();
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </Dialog>
  );
}
