import { type CatalogItem, validate } from '@onlineboard/engine';
import { ITEM_CATEGORIES } from '@onlineboard/shared';
import { ImagePlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { TagInput } from '@/features/assets/TagInput';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Textarea } from '@/ui/Field';

export const EMPTY_ITEM: CatalogItem = {
  name: '',
  category: 'Équipement',
  description: '',
  imageUrl: null,
  weight: 0,
  value: '',
  roll: null,
  tags: [],
};

/** Creation / edition d'un objet du catalogue. */
export function ItemDialog({
  cid,
  open,
  onOpenChange,
  initial,
  title,
  onSubmit,
}: {
  cid: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: CatalogItem;
  title: string;
  onSubmit: (item: CatalogItem) => Promise<void>;
}) {
  const [item, setItem] = useState<CatalogItem>(initial);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  useEffect(() => {
    if (open) setItem(initial);
  }, [open, initial]);
  const rollCheck = item.roll?.trim() ? validate(item.roll) : null;
  const rollError = rollCheck && !rollCheck.ok ? rollCheck.error : null;
  const set = (p: Partial<CatalogItem>) => setItem((x) => ({ ...x, ...p }));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!item.name.trim() || !!rollError}
            onClick={async () => {
              setBusy(true);
              try {
                await onSubmit(item);
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[8rem_1fr]">
        <button
          type="button"
          onClick={() => setPicker(true)}
          className="hatch flex aspect-square items-center justify-center overflow-hidden border border-dashed border-night-600 text-vellum-400 hover:border-wax-400 hover:text-vellum-100"
          aria-label="Choisir une image"
        >
          {item.imageUrl ? (
            <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus className="h-6 w-6" />
          )}
        </button>
        <div className="flex flex-col gap-4">
          <Field label="Nom">
            {(id) => (
              <Input
                id={id}
                value={item.name}
                maxLength={80}
                autoFocus
                onChange={(e) => set({ name: e.target.value })}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Catégorie">
              {(id) => (
                <>
                  <Input
                    id={id}
                    list="item-categories"
                    value={item.category}
                    maxLength={40}
                    onChange={(e) => set({ category: e.target.value })}
                  />
                  <datalist id="item-categories">
                    {ITEM_CATEGORIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Poids">
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  step={0.1}
                  value={item.weight}
                  onChange={(e) => set({ weight: Math.max(0, Number(e.target.value) || 0) })}
                />
              )}
            </Field>
            <Field label="Valeur">
              {(id) => (
                <Input
                  id={id}
                  value={item.value}
                  maxLength={40}
                  placeholder="15 po"
                  onChange={(e) => set({ value: e.target.value })}
                />
              )}
            </Field>
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-4">
        <Field
          label="Jet associé"
          error={rollError}
          hint="Dégâts ou effet, ex. 1d8 + @for.mod — les références viennent de la fiche du porteur."
        >
          {(id) => (
            <Input
              id={id}
              value={item.roll ?? ''}
              maxLength={200}
              className="font-mono"
              onChange={(e) => set({ roll: e.target.value || null })}
            />
          )}
        </Field>
        <Field label="Description" hint="Même syntaxe que le journal : **gras**, [[2d4+2]]…">
          {(id) => (
            <Textarea
              id={id}
              value={item.description}
              maxLength={4000}
              onChange={(e) => set({ description: e.target.value })}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <span className="label-mono">Étiquettes</span>
          <TagInput value={item.tags} max={12} onChange={(tags) => set({ tags })} />
        </div>
      </div>
      <AssetPickerDialog
        cid={cid}
        open={picker}
        onOpenChange={setPicker}
        kinds={['image']}
        onPick={(a) => set({ imageUrl: a.thumbUrl ?? a.url })}
      />
    </Dialog>
  );
}
