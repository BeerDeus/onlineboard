import {
  type AbilityMethod,
  D20_POINT_BUY,
  initiativeExpression,
  type RuleSystem,
} from '@onlineboard/engine';
import { ChevronDown, ChevronUp, Dices, Plus, Trash2 } from 'lucide-react';
import { nanoid } from 'nanoid';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Input, Select, Textarea } from '@/ui/Field';
import { FormulaInput } from './FormulaInput';

type Mutate = (fn: (s: RuleSystem) => void) => void;

const METHOD_LABELS: Record<AbilityMethod, string> = {
  pointbuy: 'Achat de points',
  roll: 'Tirage aux dés',
  manual: 'Saisie libre',
};

function Card({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-4 p-5 [--cut:16px]">
      <div className="flex items-center justify-between gap-3">
        <p className="label-mono text-wax-400">{title}</p>
        {actions}
      </div>
      {children}
    </section>
  );
}

function FieldChecklist({
  system,
  selected,
  onToggle,
  filter = () => true,
}: {
  system: RuleSystem;
  selected: string[];
  onToggle: (id: string) => void;
  filter?: (f: RuleSystem['fields'][number]) => boolean;
}) {
  const fields = system.fields.filter(filter);
  if (!fields.length) return <p className="text-xs text-vellum-400">Aucun champ disponible.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {fields.map((f) => {
        const on = selected.includes(f.id);
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onToggle(f.id)}
            className={cn(
              'px-2 py-1 text-xs transition-colors',
              on ? 'bg-wax-600 text-vellum-50' : 'bg-night-800 text-vellum-300 hover:text-vellum-50',
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}

export function CreationEditor({ system, mutate }: { system: RuleSystem; mutate: Mutate }) {
  const c = system.creation;
  const ab = c.abilities;
  const abilityIds = new Set(ab?.fieldIds ?? []);

  return (
    <div className="flex flex-col gap-5">
      <label className="flex cursor-pointer items-center gap-3 text-sm text-vellum-100">
        <input
          type="checkbox"
          className="h-4 w-4 accent-wax-500"
          checked={c.enabled}
          onChange={(e) =>
            mutate((s) => {
              s.creation.enabled = e.target.checked;
            })
          }
        />
        Les joueurs créent eux-mêmes leur personnage (assistant guidé)
      </label>

      <Card
        title="Étapes de l’assistant"
        actions={
          <Button
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() =>
              mutate((s) => {
                s.creation.steps.push({
                  id: nanoid(6),
                  title: 'Nouvelle étape',
                  description: '',
                  fieldIds: [],
                });
              })
            }
          >
            Étape
          </Button>
        }
      >
        <p className="text-xs text-vellum-400">
          Le nom et le portrait sont demandés en premier, un récapitulatif validé termine l’assistant. Une
          étape sans champ accueille la répartition des caractéristiques.
        </p>
        {c.steps.map((st, i) => (
          <div key={st.id} className="flex flex-col gap-3 border-t border-night-700 pt-4">
            <div className="flex items-center gap-2">
              <span className="font-display text-xl text-wax-400 italic">{i + 1}</span>
              <Input
                value={st.title}
                maxLength={60}
                className="h-9 flex-1"
                onChange={(e) =>
                  mutate((s) => {
                    s.creation.steps[i]!.title = e.target.value;
                  })
                }
              />
              <button
                type="button"
                disabled={i === 0}
                onClick={() =>
                  mutate((s) => {
                    const arr = s.creation.steps;
                    [arr[i - 1], arr[i]] = [arr[i]!, arr[i - 1]!];
                  })
                }
                className="p-1 text-vellum-400 hover:text-vellum-50 disabled:opacity-30"
                aria-label="Monter"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={i === c.steps.length - 1}
                onClick={() =>
                  mutate((s) => {
                    const arr = s.creation.steps;
                    [arr[i + 1], arr[i]] = [arr[i]!, arr[i + 1]!];
                  })
                }
                className="p-1 text-vellum-400 hover:text-vellum-50 disabled:opacity-30"
                aria-label="Descendre"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  mutate((s) => {
                    s.creation.steps.splice(i, 1);
                  })
                }
                className="p-1 text-vellum-400 hover:text-crimson-500"
                aria-label="Supprimer l’étape"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <Textarea
              value={st.description}
              placeholder="Consigne affichée au joueur (optionnel)"
              className="min-h-14"
              onChange={(e) =>
                mutate((s) => {
                  s.creation.steps[i]!.description = e.target.value;
                })
              }
            />
            <FieldChecklist
              system={system}
              selected={st.fieldIds}
              filter={(f) => f.type !== 'formula' && f.type !== 'resource' && !abilityIds.has(f.id)}
              onToggle={(id) =>
                mutate((s) => {
                  const step = s.creation.steps[i]!;
                  step.fieldIds = step.fieldIds.includes(id)
                    ? step.fieldIds.filter((x) => x !== id)
                    : [...step.fieldIds, id];
                })
              }
            />
          </div>
        ))}
      </Card>

      <Card
        title="Répartition des caractéristiques"
        actions={
          <label className="flex cursor-pointer items-center gap-2 text-xs text-vellum-300">
            <input
              type="checkbox"
              className="accent-wax-500"
              checked={!!ab}
              onChange={(e) =>
                mutate((s) => {
                  s.creation.abilities = e.target.checked
                    ? {
                        fieldIds: s.fields
                          .filter((f) => f.type === 'number')
                          .slice(0, 6)
                          .map((f) => f.id),
                        methods: ['pointbuy', 'manual'],
                        pointBuy: { budget: 27, min: 8, max: 15, costs: D20_POINT_BUY },
                        rollExpression: '4d6kh3',
                      }
                    : null;
                })
              }
            />
            Activée
          </label>
        }
      >
        {ab ? (
          <>
            <div className="flex flex-col gap-2">
              <span className="label-mono text-[10px]">Caractéristiques concernées</span>
              <FieldChecklist
                system={system}
                selected={ab.fieldIds}
                filter={(f) => f.type === 'number'}
                onToggle={(id) =>
                  mutate((s) => {
                    const a = s.creation.abilities!;
                    a.fieldIds = a.fieldIds.includes(id)
                      ? a.fieldIds.filter((x) => x !== id)
                      : [...a.fieldIds, id];
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="label-mono text-[10px]">Méthodes proposées au joueur</span>
              <div className="flex flex-wrap gap-4">
                {(Object.keys(METHOD_LABELS) as AbilityMethod[]).map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200">
                    <input
                      type="checkbox"
                      className="accent-wax-500"
                      checked={ab.methods.includes(m)}
                      onChange={() =>
                        mutate((s) => {
                          const a = s.creation.abilities!;
                          a.methods = a.methods.includes(m)
                            ? a.methods.filter((x) => x !== m)
                            : [...a.methods, m];
                        })
                      }
                    />
                    {METHOD_LABELS[m]}
                  </label>
                ))}
              </div>
            </div>
            {ab.methods.includes('pointbuy') && (
              <div className="grid gap-4 sm:grid-cols-4">
                {(['budget', 'min', 'max'] as const).map((k) => (
                  <div key={k} className="flex flex-col gap-1.5">
                    <span className="label-mono text-[10px]">
                      {k === 'budget' ? 'Budget' : k === 'min' ? 'Minimum' : 'Maximum'}
                    </span>
                    <Input
                      type="number"
                      value={ab.pointBuy[k]}
                      onChange={(e) =>
                        mutate((s) => {
                          s.creation.abilities!.pointBuy[k] = Number(e.target.value) || 0;
                        })
                      }
                    />
                  </div>
                ))}
                <div className="flex flex-col gap-1.5">
                  <span className="label-mono text-[10px]">Coût</span>
                  <Select
                    value={ab.pointBuy.costs ? 'table' : 'linear'}
                    onChange={(e) =>
                      mutate((s) => {
                        s.creation.abilities!.pointBuy.costs =
                          e.target.value === 'table' ? { ...D20_POINT_BUY } : null;
                      })
                    }
                  >
                    <option value="linear">1 point par cran</option>
                    <option value="table">Barème personnalisé</option>
                  </Select>
                </div>
              </div>
            )}
            {ab.methods.includes('pointbuy') && ab.pointBuy.costs && (
              <div className="flex flex-col gap-2">
                <span className="label-mono text-[10px]">Barème (valeur → coût)</span>
                <div className="flex flex-wrap gap-2">
                  {Array.from(
                    { length: Math.max(0, ab.pointBuy.max - ab.pointBuy.min + 1) },
                    (_, i) => ab.pointBuy.min + i,
                  ).map((v) => (
                    <div key={v} className="flex flex-col items-center gap-1">
                      <span className="font-mono text-xs text-vellum-300">{v}</span>
                      <Input
                        aria-label={`Coût de ${v}`}
                        type="number"
                        className="h-9 w-14 text-center"
                        value={ab.pointBuy.costs?.[String(v)] ?? ''}
                        onChange={(e) =>
                          mutate((s) => {
                            const costs = s.creation.abilities!.pointBuy.costs ?? {};
                            if (e.target.value === '') delete costs[String(v)];
                            else costs[String(v)] = Number(e.target.value) || 0;
                            s.creation.abilities!.pointBuy.costs = costs;
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {ab.methods.includes('roll') && (
              <div className="flex flex-col gap-1.5">
                <span className="label-mono flex items-center gap-1.5 text-[10px]">
                  <Dices className="h-3.5 w-3.5" /> Jet par caractéristique
                </span>
                <FormulaInput
                  ariaLabel="Jet de caractéristique"
                  kind="roll"
                  system={system}
                  value={ab.rollExpression}
                  onChange={(v) =>
                    mutate((s) => {
                      s.creation.abilities!.rollExpression = v;
                    })
                  }
                />
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-vellum-400">
            Les caractéristiques seront saisies comme les autres champs.
          </p>
        )}
      </Card>
    </div>
  );
}

export function RollsEditor({ system, mutate }: { system: RuleSystem; mutate: Mutate }) {
  const resources = system.fields.filter((f) => f.type === 'resource');
  return (
    <div className="flex flex-col gap-5">
      <Card
        title="Jets nommés (boutons d’action de la fiche)"
        actions={
          <Button
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() =>
              mutate((s) => {
                s.rolls.push({ id: nanoid(6), label: 'Nouveau jet', expression: '1d20' });
              })
            }
          >
            Jet
          </Button>
        }
      >
        {system.rolls.length === 0 && (
          <p className="text-xs text-vellum-400">
            Aucun jet nommé. Ex. « Attaque » = 1d20 + @maitrise + @for.mod
          </p>
        )}
        {system.rolls.map((r, i) => (
          <div key={r.id} className="grid gap-3 border-t border-night-700 pt-4 sm:grid-cols-[14rem_1fr_auto]">
            <Input
              aria-label="Nom du jet"
              value={r.label}
              maxLength={40}
              onChange={(e) =>
                mutate((s) => {
                  s.rolls[i]!.label = e.target.value;
                })
              }
            />
            <FormulaInput
              ariaLabel="Expression du jet"
              kind="roll"
              system={system}
              value={r.expression}
              onChange={(v) =>
                mutate((s) => {
                  s.rolls[i]!.expression = v;
                })
              }
            />
            <button
              type="button"
              onClick={() =>
                mutate((s) => {
                  s.rolls.splice(i, 1);
                })
              }
              className="h-10 p-2 text-vellum-400 hover:text-crimson-500"
              aria-label="Supprimer le jet"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </Card>
      <Card title="Jet d’initiative">
        <p className="text-xs text-vellum-400">
          Lancé par le tracker de combat. Vide : {initiativeExpression({ ...system, initiative: null })}
        </p>
        <FormulaInput
          ariaLabel="Jet d’initiative"
          kind="roll"
          system={system}
          value={system.initiative ?? ''}
          placeholder={initiativeExpression({ ...system, initiative: null })}
          onChange={(v) =>
            mutate((s) => {
              s.initiative = v.trim() ? v : null;
            })
          }
        />
      </Card>
      <Card title="Jauge des jetons liés">
        <p className="text-xs text-vellum-400">
          Un jeton posé depuis une fiche affiche cette ressource en jauge, synchronisée avec la fiche.
        </p>
        <Select
          value={system.tokenBar ?? ''}
          onChange={(e) =>
            mutate((s) => {
              s.tokenBar = e.target.value || null;
            })
          }
          className="max-w-xs"
        >
          <option value="">Aucune</option>
          {resources.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </Select>
      </Card>
    </div>
  );
}
