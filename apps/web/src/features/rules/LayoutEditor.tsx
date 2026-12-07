import type { RuleSystem, SheetSection } from '@onlineboard/engine';
import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { nanoid } from 'nanoid';
import { type DragEvent, useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Input, Select } from '@/ui/Field';
import { FIELD_ICONS } from './FieldsEditor';

const DRAG = 'application/x-onlineboard-field';

interface DragPayload {
  fieldId: string;
  /** Section d'origine (null = palette). */
  from: string | null;
}

/** Editeur de mise en page : onglets > sections > champs, par glisser-deposer. */
export function LayoutEditor({
  system,
  mutate,
}: {
  system: RuleSystem;
  mutate: (fn: (s: RuleSystem) => void) => void;
}) {
  const tabs = system.layout.tabs;
  const [tabId, setTabId] = useState(tabs[0]?.id ?? null);
  const [overSection, setOverSection] = useState<string | null>(null);
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0] ?? null;
  const placed = new Set(tabs.flatMap((t) => t.sections.flatMap((s) => s.fieldIds)));
  const fieldById = new Map(system.fields.map((f) => [f.id, f]));

  const startDrag = (e: DragEvent, p: DragPayload) => {
    e.dataTransfer.setData(DRAG, JSON.stringify(p));
    e.dataTransfer.effectAllowed = 'move';
  };

  /** Deplace un champ vers une section, avant `beforeId` (ou a la fin). */
  const drop = (sectionId: string, payload: DragPayload, beforeId: string | null) =>
    mutate((s) => {
      for (const t of s.layout.tabs)
        for (const sec of t.sections) sec.fieldIds = sec.fieldIds.filter((x) => x !== payload.fieldId);
      for (const t of s.layout.tabs) {
        const sec = t.sections.find((x) => x.id === sectionId);
        if (!sec) continue;
        const i = beforeId ? sec.fieldIds.indexOf(beforeId) : -1;
        if (i >= 0) sec.fieldIds.splice(i, 0, payload.fieldId);
        else sec.fieldIds.push(payload.fieldId);
      }
    });

  const readPayload = (e: DragEvent): DragPayload | null => {
    const raw = e.dataTransfer.getData(DRAG);
    return raw ? (JSON.parse(raw) as DragPayload) : null;
  };

  const updateSection = (id: string, patch: Partial<SheetSection>) =>
    mutate((s) => {
      for (const t of s.layout.tabs) {
        const sec = t.sections.find((x) => x.id === id);
        if (sec) Object.assign(sec, patch);
      }
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-2 border-b border-night-700">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTabId(t.id)}
              className={cn(
                '-mb-px border-b-2 px-3 pb-2 text-sm',
                t.id === tab?.id
                  ? 'border-wax-400 text-vellum-50'
                  : 'border-transparent text-vellum-400 hover:text-vellum-100',
              )}
            >
              {t.title || 'Sans titre'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const id = nanoid(6);
              mutate((s) => {
                s.layout.tabs.push({
                  id,
                  title: 'Nouvel onglet',
                  sections: [{ id: nanoid(6), title: '', columns: 2, fieldIds: [] }],
                });
              });
              setTabId(id);
            }}
            className="mb-1.5 flex items-center gap-1 px-2 text-xs text-vellum-400 hover:text-wax-300"
          >
            <Plus className="h-3.5 w-3.5" /> Onglet
          </button>
        </div>

        {tab ? (
          <>
            <div className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1.5">
                <span className="label-mono text-[10px]">Titre de l’onglet</span>
                <Input
                  value={tab.title}
                  maxLength={40}
                  onChange={(e) =>
                    mutate((s) => {
                      const t = s.layout.tabs.find((x) => x.id === tab.id);
                      if (t) t.title = e.target.value;
                    })
                  }
                />
              </div>
              <Button
                variant="danger"
                size="md"
                disabled={tabs.length <= 1}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => {
                  mutate((s) => {
                    s.layout.tabs = s.layout.tabs.filter((x) => x.id !== tab.id);
                  });
                  setTabId(tabs.find((x) => x.id !== tab.id)?.id ?? null);
                }}
              >
                Supprimer l’onglet
              </Button>
            </div>

            {tab.sections.map((sec) => (
              <section
                key={sec.id}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes(DRAG)) {
                    e.preventDefault();
                    setOverSection(sec.id);
                  }
                }}
                onDragLeave={() => setOverSection(null)}
                onDrop={(e) => {
                  setOverSection(null);
                  const p = readPayload(e);
                  if (p) drop(sec.id, p, null);
                }}
                className={cn(
                  'panel flex flex-col gap-3 p-4 [--cut:14px]',
                  overSection === sec.id && 'panel-active',
                )}
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={sec.title}
                    placeholder="Titre de section (optionnel)"
                    maxLength={60}
                    className="h-9 flex-1"
                    onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                  />
                  <Select
                    aria-label="Colonnes"
                    className="h-9 w-32"
                    value={sec.columns}
                    onChange={(e) =>
                      updateSection(sec.id, { columns: Number(e.target.value) as SheetSection['columns'] })
                    }
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n} colonne{n > 1 ? 's' : ''}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((s) => {
                        const t = s.layout.tabs.find((x) => x.id === tab.id);
                        if (t) t.sections = t.sections.filter((x) => x.id !== sec.id);
                      })
                    }
                    className="p-1.5 text-vellum-400 hover:text-crimson-500"
                    aria-label="Supprimer la section"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div
                  className="grid min-h-14 gap-1.5 border border-dashed border-night-600 p-2"
                  style={{ gridTemplateColumns: `repeat(${sec.columns}, minmax(0, 1fr))` }}
                >
                  {sec.fieldIds.length === 0 && (
                    <p className="col-span-full self-center text-center text-xs text-vellum-400">
                      Glisse des champs ici
                    </p>
                  )}
                  {sec.fieldIds.map((id) => {
                    const f = fieldById.get(id);
                    const Icon = f ? FIELD_ICONS[f.type] : X;
                    return (
                      <div
                        key={id}
                        draggable
                        onDragStart={(e) => startDrag(e, { fieldId: id, from: sec.id })}
                        onDragOver={(e) => {
                          if (e.dataTransfer.types.includes(DRAG)) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.stopPropagation();
                          setOverSection(null);
                          const p = readPayload(e);
                          if (p && p.fieldId !== id) drop(sec.id, p, id);
                        }}
                        className={cn(
                          'flex cursor-grab items-center gap-1.5 bg-night-800 px-2 py-2 text-sm active:cursor-grabbing',
                          (f?.type === 'list' || f?.type === 'longtext') && 'col-span-full',
                          !f && 'text-crimson-500',
                        )}
                      >
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-vellum-400" />
                        <Icon className="h-3.5 w-3.5 shrink-0 text-vellum-400" />
                        <span className="min-w-0 flex-1 truncate text-vellum-100">
                          {f?.label ?? `${id} (supprimé)`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSection(sec.id, { fieldIds: sec.fieldIds.filter((x) => x !== id) })
                          }
                          className="text-vellum-400 hover:text-crimson-500"
                          aria-label="Retirer de la section"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            <Button
              icon={<Plus className="h-4 w-4" />}
              className="w-fit"
              onClick={() =>
                mutate((s) => {
                  const t = s.layout.tabs.find((x) => x.id === tab.id);
                  t?.sections.push({ id: nanoid(6), title: '', columns: 2, fieldIds: [] });
                })
              }
            >
              Ajouter une section
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            className="w-fit"
            onClick={() =>
              mutate((s) => {
                s.layout.tabs.push({
                  id: nanoid(6),
                  title: 'Fiche',
                  sections: [{ id: nanoid(6), title: '', columns: 2, fieldIds: [] }],
                });
              })
            }
          >
            Créer la mise en page
          </Button>
        )}
      </div>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-24 lg:self-start">
        <p className="label-mono">Champs</p>
        <p className="text-xs text-vellum-400">
          Glisse un champ dans une section. Ceux non placés sont en premier.
        </p>
        <ul className="flex flex-col gap-1">
          {[...system.fields]
            .sort((a, b) => Number(placed.has(a.id)) - Number(placed.has(b.id)))
            .map((f) => {
              const Icon = FIELD_ICONS[f.type];
              return (
                <li
                  key={f.id}
                  draggable
                  onDragStart={(e) => startDrag(e, { fieldId: f.id, from: null })}
                  className={cn(
                    'flex cursor-grab items-center gap-2 px-2 py-1.5 text-sm',
                    placed.has(f.id) ? 'text-vellum-400' : 'bg-night-800 text-vellum-100',
                  )}
                >
                  <GripVertical className="h-3.5 w-3.5 text-vellum-400" />
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate">{f.label}</span>
                  {!placed.has(f.id) && (
                    <span className="ml-auto font-mono text-[9px] text-ochre-400 uppercase">non placé</span>
                  )}
                </li>
              );
            })}
        </ul>
      </aside>
    </div>
  );
}
