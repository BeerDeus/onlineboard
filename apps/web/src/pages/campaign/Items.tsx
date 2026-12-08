import { addItem, type CatalogItem, fromCatalog, normalizeInventory } from '@onlineboard/engine';
import type { Item, WithId } from '@onlineboard/shared';
import { Copy, Dices, Gift, MoreHorizontal, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { nanoid } from 'nanoid';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useActors } from '@/features/characters/hooks';
import { createItem, deleteItem, saveInventory, subscribeItems, updateItem } from '@/features/items/api';
import { EMPTY_ITEM, ItemDialog } from '@/features/items/ItemDialog';
import { RichText } from '@/features/journal/RichText';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { EmptyState } from '@/ui/EmptyState';
import { Input } from '@/ui/Field';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/Menu';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const toCatalog = ({ id: _i, createdAt: _c, updatedAt: _u, ...rest }: WithId<Item>): CatalogItem =>
  rest;

/** Dialogue : donner un objet a une fiche. */
function GiveDialog({ item, onClose }: { item: WithId<Item> | null; onClose: () => void }) {
  const { campaign, me, isGM } = useCampaignContext();
  const actors = useActors(campaign.id, me.id, isGM).data ?? [];
  const [qty, setQty] = useState(1);
  return (
    <Dialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title={item ? `Donner « ${item.name} »` : ''}
      description="L’objet est copié dans le sac du personnage, qui le voit aussitôt."
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="label-mono">Quantité</span>
        <Input
          type="number"
          min={1}
          max={999}
          value={qty}
          onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
          className="w-24"
          aria-label="Quantité"
        />
      </div>
      <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
        {actors.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={async () => {
                if (!item) return;
                try {
                  const inv = addItem(
                    normalizeInventory(a.inventory),
                    fromCatalog(item.id, toCatalog(item), nanoid(10), qty),
                  );
                  await saveInventory(campaign.id, a.id, inv);
                  toast.success(`${item.name} ×${qty} → ${a.name}`);
                  onClose();
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-night-800"
            >
              <Avatar name={a.name} src={a.portraitUrl} size={30} />
              <span className="flex-1 text-sm">{a.name}</span>
              <span className="font-mono text-[10px] text-vellum-400">{a.kind === 'pc' ? 'PJ' : 'PNJ'}</span>
            </button>
          </li>
        ))}
        {actors.length === 0 && <p className="text-sm text-vellum-400">Aucune fiche dans la campagne.</p>}
      </ul>
    </Dialog>
  );
}

export function Items() {
  const { campaign } = useCampaignContext();
  const cid = campaign.id;
  const sub = useSubscription<WithId<Item>[]>(`items:${cid}`, (ok, ko) => subscribeItems(cid, ok, ko));
  const items = sub.data ?? [];
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [editing, setEditing] = useState<WithId<Item> | 'new' | null>(null);
  const [giving, setGiving] = useState<WithId<Item> | null>(null);
  const [deleting, setDeleting] = useState<WithId<Item> | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const categories = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))], [items]);
  const shown = useMemo(() => {
    const nq = norm(q.trim());
    return items.filter(
      (i) =>
        (!cat || i.category === cat) &&
        (!nq || norm(`${i.name} ${i.category} ${i.tags.join(' ')} ${i.description}`).includes(nq)),
    );
  }, [items, q, cat]);

  if (sub.loading) return <FullPageSpinner />;

  return (
    <>
      <PageHeader
        eyebrow="Arsenal & grimoire"
        title="Objets"
        description="Armes, armures, potions, sorts, capacités. Donne-les aux personnages : ils rejoignent leur sac."
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
            Nouvel objet
          </Button>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title="Le coffre est vide"
          description="Crée ton premier objet : une arme avec son jet de dégâts, une potion, un sort…"
          action={
            <Button variant="primary" onClick={() => setEditing('new')}>
              Créer un objet
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-vellum-400" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Chercher un objet"
                aria-label="Chercher un objet"
                className="h-10 pl-9 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {[null, ...categories].map((c) => (
                <button
                  key={c ?? 'all'}
                  type="button"
                  onClick={() => setCat(c)}
                  className={cn(
                    'cut-sm px-3 py-1.5 text-[13px]',
                    cat === c
                      ? 'bg-wax-500/15 text-vellum-50 shadow-[inset_0_0_0_1px_var(--color-wax-400)]'
                      : 'text-vellum-400 hover:text-vellum-50',
                  )}
                >
                  {c ?? 'Tout'}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {shown.map((it) => (
              <article key={it.id} className="panel animate-rise flex flex-col gap-3 p-4 [--cut:14px]">
                <div className="flex items-start gap-3">
                  {it.imageUrl ? (
                    <img src={it.imageUrl} alt="" className="h-14 w-14 shrink-0 object-cover" />
                  ) : (
                    <div className="hex flex h-14 w-14 shrink-0 items-center justify-center bg-night-700 text-wax-400">
                      <Package className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setOpen(open === it.id ? null : it.id)}
                      className="block truncate text-left font-display text-xl text-vellum-50 hover:text-wax-300"
                    >
                      {it.name}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {it.category && <Badge tone="ochre">{it.category}</Badge>}
                      {it.roll && (
                        <span className="flex items-center gap-1 font-mono text-[11px] text-wax-300">
                          <Dices className="h-3 w-3" />
                          {it.roll}
                        </span>
                      )}
                    </div>
                  </div>
                  <Menu>
                    <MenuTrigger asChild>
                      <button
                        type="button"
                        className="p-1 text-vellum-400 hover:text-vellum-50"
                        aria-label="Actions"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem icon={<Gift />} onSelect={() => setGiving(it)}>
                        Donner à…
                      </MenuItem>
                      <MenuItem icon={<Pencil />} onSelect={() => setEditing(it)}>
                        Modifier
                      </MenuItem>
                      <MenuItem
                        icon={<Copy />}
                        onSelect={() =>
                          createItem(cid, { ...toCatalog(it), name: `${it.name} (copie)` }).catch((e) =>
                            toast.error(errorMessage(e)),
                          )
                        }
                      >
                        Dupliquer
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 />} danger onSelect={() => setDeleting(it)}>
                        Supprimer
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </div>
                <div className="flex gap-4 font-mono text-[11px] text-vellum-400">
                  <span>Poids {it.weight}</span>
                  {it.value && <span>Valeur {it.value}</span>}
                  {it.tags.length > 0 && <span className="truncate">#{it.tags.join(' #')}</span>}
                </div>
                {open === it.id && it.description && (
                  <div className="border-t border-night-700 pt-3">
                    <RichText source={it.description} className="text-sm" />
                  </div>
                )}
                <Button size="sm" icon={<Gift className="h-3.5 w-3.5" />} onClick={() => setGiving(it)}>
                  Donner à…
                </Button>
              </article>
            ))}
          </div>
          {shown.length === 0 && <p className="text-sm text-vellum-400">Aucun objet ne correspond.</p>}
        </div>
      )}

      <ItemDialog
        cid={cid}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing === 'new' ? 'Nouvel objet' : 'Modifier l’objet'}
        initial={editing && editing !== 'new' ? toCatalog(editing) : EMPTY_ITEM}
        onSubmit={async (item) => {
          try {
            if (editing === 'new') await createItem(cid, item);
            else if (editing) await updateItem(cid, editing.id, item);
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
      <GiveDialog item={giving} onClose={() => setGiving(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Supprimer « ${deleting?.name} » ?`}
        description="Les exemplaires déjà dans les sacs des personnages sont conservés."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          if (deleting) await deleteItem(cid, deleting.id).catch((e) => toast.error(errorMessage(e)));
        }}
      />
    </>
  );
}
