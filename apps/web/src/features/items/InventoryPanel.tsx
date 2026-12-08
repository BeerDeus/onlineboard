import {
  addItem,
  changeQty,
  fromCatalog,
  type InventoryItem,
  moveItem,
  normalizeInventory,
  removeItem,
  totalWeight,
  updateItem,
} from '@onlineboard/engine';
import type { Actor, Item, WithId } from '@onlineboard/shared';
import { Dices, GripVertical, Minus, Package, Plus, Search, Shield, ShieldCheck, Trash2 } from 'lucide-react';
import { nanoid } from 'nanoid';
import { type DragEvent, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { SheetRollRequest } from '@/features/characters/api';
import { RichText } from '@/features/journal/RichText';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Field';
import { saveInventory, subscribeItems } from './api';

const INV_DRAG = 'application/x-onlineboard-inv';

function CatalogPicker({
  cid,
  open,
  onOpenChange,
  onPick,
}: {
  cid: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (item: WithId<Item>) => void;
}) {
  const sub = useSubscription<WithId<Item>[]>(open ? `items:${cid}` : null, (ok, ko) =>
    subscribeItems(cid, ok, ko),
  );
  const [q, setQ] = useState('');
  const list = (sub.data ?? []).filter((i) =>
    `${i.name} ${i.category}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Ajouter depuis le catalogue" size="lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-vellum-400" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher"
          aria-label="Chercher dans le catalogue"
          className="h-10 pl-9 text-sm"
          autoFocus
        />
      </div>
      <ul className="flex max-h-96 flex-col overflow-y-auto">
        {list.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              onClick={() => onPick(i)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-night-800"
            >
              <Package className="h-4 w-4 text-wax-400" />
              <span className="flex-1 text-sm">{i.name}</span>
              <span className="font-mono text-[10px] text-vellum-400">{i.category}</span>
            </button>
          </li>
        ))}
        {sub.data && list.length === 0 && (
          <p className="px-3 py-4 text-sm text-vellum-400">Aucun objet. Crée-les dans la page Objets.</p>
        )}
      </ul>
    </Dialog>
  );
}

/** Sac d'un personnage : quantites, equipement, jets d'objets, reordonnancement. */
export function InventoryPanel({
  cid,
  actor,
  canEdit,
  isGM,
  onRoll,
  compact,
}: {
  cid: string;
  actor: WithId<Actor>;
  canEdit: boolean;
  isGM: boolean;
  onRoll?: (req: SheetRollRequest, e: { secret: boolean }) => void;
  compact?: boolean;
}) {
  const remote = useMemo(() => normalizeInventory(actor.inventory), [actor.inventory]);
  // Copie locale optimiste : clics rapides sans attendre le serveur
  const [inv, setInv] = useState(remote);
  useEffect(() => setInv(remote), [remote]);
  const [open, setOpen] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState('');
  const [over, setOver] = useState<number | null>(null);

  const commit = (next: InventoryItem[]) => {
    setInv(next);
    saveInventory(cid, actor.id, next).catch((e) => {
      toast.error(errorMessage(e));
      setInv(remote);
    });
  };
  const safe = (fn: () => InventoryItem[]) => {
    try {
      commit(fn());
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const onDrop = (e: DragEvent, index: number) => {
    const id = e.dataTransfer.getData(INV_DRAG);
    setOver(null);
    if (!id || !canEdit) return;
    e.preventDefault();
    const from = inv.findIndex((x) => x.id === id);
    commit(moveItem(inv, id, from < index ? index - 1 : index));
  };

  const equipped = inv.filter((x) => x.equipped);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-vellum-400">
        <span>
          {inv.length} objet{inv.length > 1 ? 's' : ''}
        </span>
        <span>
          · {equipped.length} équipé{equipped.length > 1 ? 's' : ''}
        </span>
        <span>· Poids {totalWeight(inv)}</span>
      </div>
      {inv.length === 0 && (
        <p className="hatch border border-dashed border-night-600 px-4 py-6 text-center text-sm text-vellum-400">
          Le sac est vide.
        </p>
      )}
      <ul className="flex flex-col" onDragLeave={() => setOver(null)}>
        {inv.map((it, i) => (
          <li
            key={it.id}
            draggable={canEdit}
            onDragStart={(e) => {
              e.dataTransfer.setData(INV_DRAG, it.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!canEdit || !e.dataTransfer.types.includes(INV_DRAG)) return;
              e.preventDefault();
              setOver(i);
            }}
            onDrop={(e) => onDrop(e, i)}
            className={cn(
              'border-l-2 border-t border-t-night-800 bg-night-950/30',
              it.equipped ? 'border-l-verdigris-400' : 'border-l-night-700',
              over === i && 'shadow-[inset_0_2px_0_var(--color-wax-400)]',
            )}
          >
            <div className="flex items-center gap-2 px-2 py-1.5">
              {canEdit && <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-night-500" />}
              <button
                type="button"
                onClick={() => setOpen(open === it.id ? null : it.id)}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-sm text-vellum-100">{it.name}</span>
                {!compact && it.category && (
                  <span className="block truncate font-mono text-[10px] text-vellum-400">{it.category}</span>
                )}
              </button>
              {it.roll && onRoll && (
                <button
                  type="button"
                  title={`${it.roll} — Maj+clic : jet secret`}
                  aria-label={`Jet de ${it.name}`}
                  onClick={(e) => onRoll({ expression: it.roll!, label: it.name }, { secret: e.shiftKey })}
                  className="cut-sm flex h-7 w-7 items-center justify-center bg-night-800 text-wax-400 hover:bg-wax-500 hover:text-vellum-50"
                >
                  <Dices className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => commit(updateItem(inv, it.id, { equipped: !it.equipped }))}
                aria-label={it.equipped ? `Déséquiper ${it.name}` : `Équiper ${it.name}`}
                title={it.equipped ? 'Équipé' : 'Équiper'}
                className={cn(
                  'flex h-7 w-7 items-center justify-center',
                  it.equipped ? 'text-verdigris-400' : 'text-vellum-400 hover:text-vellum-50',
                )}
              >
                {it.equipped ? <ShieldCheck className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
              </button>
              <div className="flex items-center">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => commit(changeQty(inv, it.id, -1))}
                    aria-label={`Un de moins : ${it.name}`}
                    className="flex h-7 w-6 items-center justify-center text-vellum-400 hover:text-vellum-50"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                )}
                <span className="w-8 text-center font-mono text-xs tabular-nums text-vellum-100">
                  ×{it.qty}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => commit(changeQty(inv, it.id, 1))}
                    aria-label={`Un de plus : ${it.name}`}
                    className="flex h-7 w-6 items-center justify-center text-vellum-400 hover:text-vellum-50"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
            {open === it.id && (
              <div className="flex flex-col gap-2 border-t border-night-800 px-3 py-3">
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-vellum-400">
                  {it.category && <Badge tone="ochre">{it.category}</Badge>}
                  <span>Poids unitaire {it.weight}</span>
                  {it.roll && <span className="text-wax-300">Jet {it.roll}</span>}
                </div>
                {it.description ? (
                  <RichText
                    source={it.description}
                    className="text-sm"
                    onRoll={
                      onRoll
                        ? (expression, label) =>
                            onRoll({ expression, label: `${it.name} — ${label}` }, { secret: false })
                        : undefined
                    }
                  />
                ) : (
                  <p className="text-xs text-vellum-400 italic">Pas de description.</p>
                )}
                {canEdit && (
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => commit(removeItem(inv, it.id))}
                    >
                      Jeter
                    </Button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
        {canEdit && inv.length > 0 && (
          <li
            className={cn('h-3', over === inv.length && 'shadow-[inset_0_2px_0_var(--color-wax-400)]')}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(INV_DRAG)) return;
              e.preventDefault();
              setOver(inv.length);
            }}
            onDrop={(e) => onDrop(e, inv.length)}
          />
        )}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex min-w-48 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = draft.trim();
              if (!name) return;
              safe(() =>
                addItem(inv, {
                  id: nanoid(10),
                  itemId: null,
                  name: name.slice(0, 80),
                  category: '',
                  qty: 1,
                  weight: 0,
                  equipped: false,
                  description: '',
                  roll: null,
                  imageUrl: null,
                }),
              );
              setDraft('');
            }}
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Objet libre (corde, torche…)"
              aria-label="Nouvel objet libre"
              className="h-9 text-sm"
            />
            <Button size="sm" type="submit" icon={<Plus className="h-3.5 w-3.5" />} disabled={!draft.trim()}>
              Ajouter
            </Button>
          </form>
          {isGM && (
            <Button
              size="sm"
              variant="outline"
              icon={<Package className="h-3.5 w-3.5" />}
              onClick={() => setPicker(true)}
            >
              Catalogue
            </Button>
          )}
        </div>
      )}
      {isGM && (
        <CatalogPicker
          cid={cid}
          open={picker}
          onOpenChange={setPicker}
          onPick={(item) => {
            const { id: _i, createdAt: _c, updatedAt: _u, ...cat } = item;
            safe(() => addItem(inv, fromCatalog(item.id, cat, nanoid(10))));
            toast.success(`${item.name} ajouté au sac.`);
          }}
        />
      )}
    </div>
  );
}
