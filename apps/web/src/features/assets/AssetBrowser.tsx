import {
  ACCEPTED_EXTENSIONS,
  ASSET_KIND_LABELS,
  type Asset,
  type AssetKind,
  CAMPAIGN_STORAGE_QUOTA,
  type WithId,
} from '@onlineboard/shared';
import {
  ChevronRight,
  Folder as FolderIcon,
  FolderPlus,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type DragEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { formatBytes } from '@/lib/bytes';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { relativeTime } from '@/lib/format';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { Input, Select } from '@/ui/Field';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { FullPageSpinner } from '@/ui/Spinner';
import { AssetDetailsDialog } from './AssetDetailsDialog';
import { AssetKindIcon, AssetThumb } from './AssetThumb';
import { createFolder, deleteAssets, deleteFolder, moveAssets, renameFolder } from './api';
import { ASSET_DRAG_TYPE, FolderTree } from './FolderTree';
import { childrenOf, type Folder, flattenTree, isWithin, pathTo } from './folders';
import { useAssets, useFolders, useWindowFileDrop } from './hooks';
import { useUploads } from './uploadStore';

type Sort = 'recent' | 'name' | 'size';
type View = 'grid' | 'list';

export interface AssetBrowserProps {
  cid: string;
  /** manage : bibliotheque complete ; pick : selection d'un fichier. */
  mode?: 'manage' | 'pick';
  /** Types autorises (filtre force en mode pick). */
  kinds?: AssetKind[];
  onPick?: (asset: WithId<Asset>) => void;
}

function FolderNameDialog({
  open,
  title,
  initial,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(initial), [initial]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={title}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            await onSubmit(name);
            onClose();
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          autoFocus
          placeholder="Cartes du monde"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>
            Valider
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function StorageGauge({ used }: { used: number }) {
  const pct = Math.min(100, (used / CAMPAIGN_STORAGE_QUOTA) * 100);
  return (
    <div className="flex flex-col gap-1.5 text-xs text-ink-400">
      <div className="flex justify-between">
        <span>Stockage</span>
        <span>
          {formatBytes(used)} / {formatBytes(CAMPAIGN_STORAGE_QUOTA)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
        <div
          className={cn(
            'h-full rounded-full',
            pct > 90 ? 'bg-ember-500' : 'bg-gradient-to-r from-gold-600 to-gold-400',
          )}
          style={{ width: `${Math.max(pct, 1)}%` }}
        />
      </div>
    </div>
  );
}

export function AssetBrowser({ cid, mode = 'manage', kinds, onPick }: AssetBrowserProps) {
  const user = useCurrentUser();
  const assets = useAssets(cid);
  const folderSub = useFolders(cid);
  const enqueue = useUploads((s) => s.enqueue);
  const folders: Folder[] = folderSub.data ?? [];
  const all = assets.data ?? [];

  const [folderId, setFolderIdRaw] = useState<string | null>(null);
  /** Vue a plat de tous les fichiers (par defaut dans le selecteur). */
  const [flat, setFlat] = useState(mode === 'pick');
  const setFolderId = (id: string | null) => {
    setFlat(false);
    setFolderIdRaw(id);
  };
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<AssetKind | 'all'>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<View>('grid');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<
    { mode: 'create' } | { mode: 'rename'; folder: Folder } | null
  >(null);
  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const used = useMemo(() => all.reduce((s, a) => s + a.size, 0), [all]);
  const allowedKinds = kinds ?? null;
  const searching = query.trim() !== '';

  // Si le dossier courant disparait (supprime ailleurs), on remonte a la racine.
  useEffect(() => {
    if (folderId && folderSub.data && !folderSub.data.some((f) => f.id === folderId)) setFolderIdRaw(null);
  }, [folderId, folderSub.data]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = all.filter(
      (a) =>
        (searching || flat || a.folderId === folderId) &&
        (kind === 'all' || a.kind === kind) &&
        (!allowedKinds || allowedKinds.includes(a.kind)) &&
        (!q || a.name.toLowerCase().includes(q) || a.tags.some((t) => t.includes(q.replace(/^#/, '')))),
    );
    const cmp: Record<Sort, (a: Asset, b: Asset) => number> = {
      recent: (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }),
      size: (a, b) => b.size - a.size,
    };
    return list.sort(cmp[sort]);
  }, [all, folderId, flat, kind, allowedKinds, query, searching, sort]);

  const subfolders = searching || flat ? [] : childrenOf(folders, folderId);
  const details = detailsId ? (all.find((a) => a.id === detailsId) ?? null) : null;
  const selectedAssets = all.filter((a) => selected.has(a.id));

  function upload(files: File[]) {
    const { accepted, rejected } = enqueue({
      cid,
      uid: user.uid,
      files,
      folderId,
      remainingQuota: CAMPAIGN_STORAGE_QUOTA - used,
    });
    if (rejected.length) {
      toast.error(`${rejected.length} fichier(s) refusé(s)`, {
        description: rejected.slice(0, 5).join('\n'),
      });
    }
    if (accepted) toast.message(`${accepted} fichier(s) en cours d’envoi`);
  }

  const dropping = useWindowFileDrop(upload);

  async function move(ids: string[], target: string | null) {
    const movable = ids.filter((id) => all.find((a) => a.id === id)?.folderId !== target);
    if (!movable.length) return;
    try {
      await moveAssets(cid, movable, target);
      setSelected(new Set());
      toast.success(`${movable.length} fichier(s) déplacé(s)`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function onCardClick(e: MouseEvent, a: WithId<Asset>) {
    if (mode === 'pick') return onPick?.(a);
    if (e.shiftKey || e.ctrlKey || e.metaKey || selected.size > 0) return toggle(a.id);
    setDetailsId(a.id);
  }

  function onDragStart(e: DragEvent, a: WithId<Asset>) {
    const ids = selected.has(a.id) ? [...selected] : [a.id];
    e.dataTransfer.setData(ASSET_DRAG_TYPE, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'move';
  }

  // Raccourcis clavier : Echap, Ctrl+A, Suppr
  useEffect(() => {
    if (mode !== 'manage') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key === 'Escape') setSelected(new Set());
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(new Set(visible.map((a) => a.id)));
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) setBulkDelete(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, visible, selected.size]);

  if (assets.loading || folderSub.loading) return <FullPageSpinner />;
  if (assets.error) return <p className="text-sm text-ember-500">{errorMessage(assets.error)}</p>;

  const breadcrumb = pathTo(folders, folderId);
  const kindChoices = (Object.keys(ASSET_KIND_LABELS) as AssetKind[]).filter(
    (k) => !allowedKinds || allowedKinds.includes(k),
  );

  return (
    <div className="relative grid gap-5 lg:grid-cols-[15rem_1fr]">
      {/* Barre laterale */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <Button
          variant="primary"
          icon={<Upload className="h-4 w-4" />}
          onClick={() => fileInput.current?.click()}
        >
          Importer des fichiers
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_EXTENSIONS.join(',')}
          onChange={(e) => {
            upload(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <div className="surface p-2">
          <FolderTree
            folders={folders}
            current={flat ? undefined : folderId}
            onSelect={setFolderId}
            onSelectAll={() => setFlat(true)}
            onDropAssets={move}
          />
          <button
            type="button"
            onClick={() => setFolderDialog({ mode: 'create' })}
            className="mt-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100"
          >
            <FolderPlus className="h-4 w-4" /> Nouveau dossier
          </button>
        </div>
        <StorageGauge used={used} />
        {mode === 'manage' && (
          <p className="hidden text-xs leading-relaxed text-ink-400/80 lg:block">
            Glisse des fichiers n’importe où sur la page pour les importer. Glisse des fichiers sur un dossier
            pour les y ranger. <kbd className="text-ink-300">Maj</kbd>/
            <kbd className="text-ink-300">Ctrl</kbd>+clic pour une sélection multiple.
          </p>
        )}
      </aside>

      {/* Contenu */}
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <button
              type="button"
              onClick={() => setFolderId(null)}
              className={cn(
                'rounded px-1.5 py-0.5 hover:bg-ink-800',
                !folderId ? 'text-ink-100' : 'text-ink-400',
              )}
            >
              Bibliothèque
            </button>
            {breadcrumb.map((f) => (
              <span key={f.id} className="flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-ink-600" />
                <button
                  type="button"
                  onClick={() => setFolderId(f.id)}
                  className={cn(
                    'rounded px-1.5 py-0.5 hover:bg-ink-800',
                    f.id === folderId ? 'text-ink-100' : 'text-ink-400',
                  )}
                >
                  {f.name}
                </button>
              </span>
            ))}
            {flat && !searching && <span className="ml-2 text-ink-400">— tous les fichiers</span>}
            {searching && <span className="ml-2 text-ink-400">— recherche dans toute la bibliothèque</span>}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher par nom ou #tag…"
                className="pl-9"
                aria-label="Rechercher"
              />
            </div>
            <div className="flex gap-2">
              <Select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                aria-label="Trier"
                className="w-40"
              >
                <option value="recent">Plus récents</option>
                <option value="name">Nom</option>
                <option value="size">Taille</option>
              </Select>
              <div className="flex rounded-lg border border-ink-700">
                {(['grid', 'list'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    aria-label={v === 'grid' ? 'Vue grille' : 'Vue liste'}
                    className={cn(
                      'px-2.5 first:rounded-l-lg last:rounded-r-lg',
                      view === v ? 'bg-ink-800 text-gold-300' : 'text-ink-400 hover:text-ink-100',
                    )}
                  >
                    {v === 'grid' ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {kindChoices.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {(['all', ...kindChoices] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
                    kind === k
                      ? 'border-gold-500/50 bg-gold-500/10 text-gold-300'
                      : 'border-ink-700 text-ink-400 hover:text-ink-100',
                  )}
                >
                  {k !== 'all' && <AssetKindIcon kind={k} className="h-3.5 w-3.5" />}
                  {k === 'all' ? 'Tout' : ASSET_KIND_LABELS[k]}
                </button>
              ))}
            </div>
          )}
        </div>

        {selected.size > 0 && mode === 'manage' && (
          <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-gold-500/30 bg-ink-900/95 px-3 py-2 backdrop-blur">
            <span className="text-sm text-gold-300">{selected.size} sélectionné(s)</span>
            <Select
              value=""
              onChange={(e) => move([...selected], e.target.value === '__root' ? null : e.target.value)}
              className="h-8 w-48"
              aria-label="Déplacer vers"
            >
              <option value="" disabled>
                Déplacer vers…
              </option>
              <option value="__root">Bibliothèque (racine)</option>
              {flattenTree(folders).map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {`${'  '.repeat(depth)}${folder.name}`}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setBulkDelete(true)}
            >
              Supprimer
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<X className="h-4 w-4" />}
              onClick={() => setSelected(new Set())}
            >
              Désélectionner
            </Button>
          </div>
        )}

        {subfolders.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {subfolders.map((f) => (
              <FolderTile
                key={f.id}
                folder={f}
                count={all.filter((a) => a.folderId === f.id).length}
                onOpen={() => setFolderId(f.id)}
                onRename={() => setFolderDialog({ mode: 'rename', folder: f })}
                onDelete={() => setDeletingFolder(f)}
                onDropAssets={(ids) => move(ids, f.id)}
              />
            ))}
          </div>
        )}

        {visible.length === 0 ? (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-ink-700 px-6 py-16 text-center text-ink-400 transition-colors hover:border-gold-500/50 hover:text-ink-100"
          >
            <Upload className="h-8 w-8 text-gold-400" />
            <span className="text-sm">
              {searching || kind !== 'all'
                ? 'Aucun fichier ne correspond.'
                : 'Dépose tes cartes, tokens, modèles 3D, musiques ou PDF ici, ou clique pour parcourir.'}
            </span>
          </button>
        ) : view === 'grid' ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {visible.map((a) => (
              <div key={a.id} className="group relative">
                <button
                  type="button"
                  draggable={mode === 'manage'}
                  onDragStart={(e) => onDragStart(e, a)}
                  onClick={(e) => onCardClick(e, a)}
                  className={cn(
                    'surface flex w-full cursor-pointer flex-col overflow-hidden text-left transition-all hover:border-gold-500/40',
                    selected.has(a.id) && 'border-gold-400 ring-1 ring-gold-400',
                  )}
                >
                  <AssetThumb asset={a} className="aspect-square w-full" />
                  <span className="flex flex-col gap-0.5 p-2">
                    <span className="truncate text-xs text-ink-100" title={a.name}>
                      {a.name}
                    </span>
                    <span className="text-[11px] text-ink-400">{formatBytes(a.size)}</span>
                  </span>
                </button>
                {mode === 'manage' && (
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => toggle(a.id)}
                    aria-label={`Sélectionner ${a.name}`}
                    className={cn(
                      'absolute top-2 left-2 h-4.5 w-4.5 cursor-pointer accent-gold-400 transition-opacity',
                      selected.has(a.id)
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 focus:opacity-100',
                    )}
                  />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="surface divide-y divide-ink-800">
            {visible.map((a) => (
              <button
                type="button"
                key={a.id}
                draggable={mode === 'manage'}
                onDragStart={(e) => onDragStart(e, a)}
                onClick={(e) => onCardClick(e, a)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-ink-800/60',
                  selected.has(a.id) && 'bg-gold-500/10',
                )}
              >
                <AssetThumb asset={a} className="h-10 w-10 shrink-0 rounded" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink-100">{a.name}</span>
                <span className="hidden text-xs text-ink-400 sm:block">{ASSET_KIND_LABELS[a.kind]}</span>
                <span className="w-16 text-right text-xs text-ink-400">{formatBytes(a.size)}</span>
                <span className="hidden w-28 text-right text-xs text-ink-400 md:block">
                  {relativeTime(a.createdAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {dropping && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-gold-400 px-16 py-12 text-gold-300">
            <Upload className="h-10 w-10" />
            <p className="font-display text-xl">Déposer pour importer</p>
            <p className="text-sm text-ink-300">dans « {breadcrumb.at(-1)?.name ?? 'Bibliothèque'} »</p>
          </div>
        </div>
      )}

      {mode === 'manage' && (
        <AssetDetailsDialog cid={cid} asset={details} folders={folders} onClose={() => setDetailsId(null)} />
      )}

      <FolderNameDialog
        open={!!folderDialog}
        title={folderDialog?.mode === 'rename' ? 'Renommer le dossier' : 'Nouveau dossier'}
        initial={folderDialog?.mode === 'rename' ? folderDialog.folder.name : ''}
        onClose={() => setFolderDialog(null)}
        onSubmit={async (name) => {
          if (folderDialog?.mode === 'rename') await renameFolder(cid, folderDialog.folder.id, name);
          else setFolderId(await createFolder(cid, name, folderId));
        }}
      />
      <ConfirmDialog
        open={!!deletingFolder}
        onOpenChange={(o) => !o && setDeletingFolder(null)}
        title={`Supprimer le dossier « ${deletingFolder?.name ?? ''} » ?`}
        description="Son contenu (fichiers et sous-dossiers) est conservé et remonte d’un niveau."
        confirmLabel="Supprimer le dossier"
        danger
        onConfirm={async () => {
          if (!deletingFolder) return;
          try {
            if (folderId && isWithin(folders, folderId, deletingFolder.id))
              setFolderId(deletingFolder.parentId);
            await deleteFolder(cid, deletingFolder, all, folders);
            toast.success('Dossier supprimé.');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
      <ConfirmDialog
        open={bulkDelete}
        onOpenChange={setBulkDelete}
        title={`Supprimer ${selected.size} fichier(s) ?`}
        description="Ces fichiers seront définitivement supprimés."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          try {
            await deleteAssets(cid, selectedAssets);
            setSelected(new Set());
            toast.success('Fichiers supprimés.');
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </div>
  );
}

function FolderTile({
  folder,
  count,
  onOpen,
  onRename,
  onDelete,
  onDropAssets,
}: {
  folder: Folder;
  count: number;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onDropAssets: (ids: string[]) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer.getData(ASSET_DRAG_TYPE);
        if (raw) {
          e.preventDefault();
          onDropAssets(JSON.parse(raw) as string[]);
        }
      }}
      className={cn(
        'surface group flex items-center gap-2 py-1 pr-1 pl-3 transition-colors hover:border-gold-500/40',
        over && 'border-gold-400 bg-gold-500/10',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
      >
        <FolderIcon className="h-5 w-5 shrink-0 text-gold-400" />
        <span className="min-w-0">
          <span className="block truncate text-sm text-ink-100">{folder.name}</span>
          <span className="block text-[11px] text-ink-400">{count} fichier(s)</span>
        </span>
      </button>
      <Menu>
        <MenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label={`Options du dossier ${folder.name}`}>
            <MoreVertical className="h-4 w-4" />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem icon={<Pencil />} onSelect={onRename}>
            Renommer
          </MenuItem>
          <MenuItem icon={<Trash2 />} danger onSelect={onDelete}>
            Supprimer
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
