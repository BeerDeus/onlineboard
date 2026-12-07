import { ChevronRight, Files, Folder as FolderIcon, FolderOpen, Library } from 'lucide-react';
import { type DragEvent, useState } from 'react';
import { cn } from '@/lib/cn';
import { childrenOf, type Folder, pathTo } from './folders';

export const ASSET_DRAG_TYPE = 'application/x-onlineboard-assets';

function useDropTarget(onDropIds: (ids: string[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setOver(true);
        }
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        const raw = e.dataTransfer.getData(ASSET_DRAG_TYPE);
        if (!raw) return;
        e.preventDefault();
        onDropIds(JSON.parse(raw) as string[]);
      },
    },
  };
}

function Node({
  folder,
  folders,
  current,
  depth,
  onSelect,
  onDropAssets,
}: {
  folder: Folder;
  folders: Folder[];
  current: string | null | undefined;
  depth: number;
  onSelect: (id: string) => void;
  onDropAssets: (ids: string[], folderId: string | null) => void;
}) {
  const kids = childrenOf(folders, folder.id);
  const inPath = pathTo(folders, current ?? null).some((f) => f.id === folder.id);
  const [open, setOpen] = useState(inPath);
  const active = current === folder.id;
  const drop = useDropTarget((ids) => onDropAssets(ids, folder.id));
  return (
    <li>
      <div
        {...drop.props}
        className={cn(
          'group flex items-center gap-1 rounded-md pr-2 text-sm transition-colors',
          active ? 'bg-gold-500/10 text-gold-300' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100',
          drop.over && 'ring-1 ring-gold-400',
        )}
        style={{ paddingLeft: depth * 14 + 4 }}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn('rounded p-0.5', !kids.length && 'invisible')}
          aria-label={open ? 'Replier' : 'Déplier'}
        >
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', (open || inPath) && 'rotate-90')} />
        </button>
        <button
          type="button"
          onClick={() => onSelect(folder.id)}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
        >
          {active ? <FolderOpen className="h-4 w-4 shrink-0" /> : <FolderIcon className="h-4 w-4 shrink-0" />}
          <span className="truncate">{folder.name}</span>
        </button>
      </div>
      {(open || inPath) && kids.length > 0 && (
        <ul>
          {kids.map((k) => (
            <Node
              key={k.id}
              folder={k}
              folders={folders}
              current={current}
              depth={depth + 1}
              onSelect={onSelect}
              onDropAssets={onDropAssets}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function FolderTree({
  folders,
  current,
  onSelect,
  onSelectAll,
  onDropAssets,
}: {
  folders: Folder[];
  /** undefined = vue "tous les fichiers" active. */
  current: string | null | undefined;
  onSelect: (id: string | null) => void;
  onSelectAll: () => void;
  onDropAssets: (ids: string[], folderId: string | null) => void;
}) {
  const drop = useDropTarget((ids) => onDropAssets(ids, null));
  return (
    <nav aria-label="Dossiers">
      <button
        type="button"
        onClick={onSelectAll}
        className={cn(
          'mb-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          current === undefined
            ? 'bg-gold-500/10 text-gold-300'
            : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100',
        )}
      >
        <Files className="h-4 w-4" /> Tous les fichiers
      </button>
      <button
        type="button"
        {...drop.props}
        onClick={() => onSelect(null)}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          current === null
            ? 'bg-gold-500/10 text-gold-300'
            : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100',
          drop.over && 'ring-1 ring-gold-400',
        )}
      >
        <Library className="h-4 w-4" /> Bibliothèque
      </button>
      <ul className="mt-1">
        {childrenOf(folders, null).map((f) => (
          <Node
            key={f.id}
            folder={f}
            folders={folders}
            current={current}
            depth={0}
            onSelect={onSelect}
            onDropAssets={onDropAssets}
          />
        ))}
      </ul>
    </nav>
  );
}
