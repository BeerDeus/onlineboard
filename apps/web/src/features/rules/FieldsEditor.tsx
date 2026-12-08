import {
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  type FieldDef,
  type FieldType,
  ID_PATTERN,
  type ListColumn,
  type RuleSystem,
  slugify,
} from '@onlineboard/engine';
import {
  Calculator,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Gauge,
  Hash,
  List,
  ListOrdered,
  Plus,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { cn } from '@/lib/cn';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Input, Select, Textarea } from '@/ui/Field';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { FormulaInput } from './FormulaInput';

export const FIELD_ICONS: Record<FieldType, typeof Hash> = {
  number: Hash,
  text: Type,
  longtext: Type,
  boolean: CheckSquare,
  select: ListOrdered,
  resource: Gauge,
  formula: Calculator,
  list: Table2,
};

const base = { description: '', playerEditable: false, gmOnly: false };

export function newField(type: FieldType, taken: string[]): FieldDef {
  const labels: Record<FieldType, string> = {
    number: 'Nouvelle valeur',
    text: 'Nouveau texte',
    longtext: 'Notes',
    boolean: 'Option',
    select: 'Choix',
    resource: 'Ressource',
    formula: 'Valeur calculée',
    list: 'Tableau',
  };
  const label = labels[type];
  const id = slugify(label, taken);
  switch (type) {
    case 'number':
      return { ...base, type, id, label, default: 0, min: null, max: null, modifier: null, roll: null };
    case 'text':
    case 'longtext':
      return { ...base, type, id, label, default: '', playerEditable: true };
    case 'boolean':
      return { ...base, type, id, label, default: false, playerEditable: true };
    case 'select':
      return {
        ...base,
        type,
        id,
        label,
        options: [{ value: 'option_1', label: 'Option 1' }],
        default: 'option_1',
      };
    case 'resource':
      return { ...base, type, id, label, max: '10', playerEditable: true };
    case 'formula':
      return { ...base, type, id, label, formula: '0', roll: null };
    case 'list':
      return {
        ...base,
        type,
        id,
        label,
        columns: [{ id: 'nom', label: 'Nom', type: 'text' }],
        roll: null,
        playerEditable: true,
      };
  }
}

/** Libellé + contrôle. `group` : plusieurs contrôles (chacun porte alors son propre nom accessible). */
function Row({
  label,
  hint,
  group,
  children,
}: {
  label: string;
  hint?: string;
  group?: boolean;
  children: ReactNode;
}) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="flex flex-col gap-1.5">
      <span className="label-mono text-[10px]">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-vellum-400">{hint}</span>}
    </Tag>
  );
}

const numOrNull = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Number(s));

function FieldForm({
  field,
  system,
  onChange,
  idTaken,
}: {
  field: FieldDef;
  system: RuleSystem;
  onChange: (f: FieldDef) => void;
  idTaken: (id: string) => boolean;
}) {
  const [idDraft, setIdDraft] = useState(field.id);
  const idError = !ID_PATTERN.test(idDraft)
    ? 'Minuscules, chiffres et _ ; commence par une lettre.'
    : idDraft !== field.id && idTaken(idDraft)
      ? 'Identifiant déjà utilisé.'
      : null;
  const set = (patch: Partial<FieldDef>) => onChange({ ...field, ...patch } as FieldDef);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Row label="Libellé">
          <Input value={field.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} />
        </Row>
        <Row label="Référence" hint={idError ?? `Utilisable dans les formules : @${field.id}`}>
          <Input
            value={idDraft}
            className={cn('font-mono', idError && 'shadow-[inset_0_-2px_0_var(--color-crimson-500)]')}
            onChange={(e) => setIdDraft(e.target.value.toLowerCase())}
            onBlur={() => {
              if (!idError && idDraft !== field.id) set({ id: idDraft });
              else setIdDraft(field.id);
            }}
          />
        </Row>
      </div>
      <Row label="Aide (optionnel)">
        <Input
          value={field.description}
          maxLength={200}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Affiché au survol"
        />
      </Row>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200">
          <input
            type="checkbox"
            className="accent-wax-500"
            checked={field.playerEditable}
            onChange={(e) => set({ playerEditable: e.target.checked })}
          />
          Modifiable par le joueur en jeu
        </label>
        <label
          className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200"
          title="Masqué de la fiche côté joueur. Pour un vrai secret, utilise les notes MJ."
        >
          <input
            type="checkbox"
            className="accent-wax-500"
            checked={field.gmOnly}
            onChange={(e) => set({ gmOnly: e.target.checked })}
          />
          Affiché au MJ seulement
        </label>
      </div>

      <div className="rule-double" />

      {field.type === 'number' && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Row label="Par défaut">
              <Input
                type="number"
                value={field.default}
                onChange={(e) => set({ default: Number(e.target.value) || 0 })}
              />
            </Row>
            <Row label="Minimum">
              <Input
                type="number"
                value={field.min ?? ''}
                onChange={(e) => set({ min: numOrNull(e.target.value) })}
              />
            </Row>
            <Row label="Maximum">
              <Input
                type="number"
                value={field.max ?? ''}
                onChange={(e) => set({ max: numOrNull(e.target.value) })}
              />
            </Row>
          </div>
          <Row
            label="Modificateur (optionnel)"
            hint={`Expose @${field.id}.mod. Ex. floor((@${field.id} - 10) / 2)`}
          >
            <FormulaInput
              ariaLabel="Formule du modificateur"
              kind="formula"
              system={system}
              value={field.modifier ?? ''}
              onChange={(v) => set({ modifier: v.trim() ? v : null })}
            />
          </Row>
          <Row label="Jet associé (optionnel)" hint="Ex. 1d20 + @self.mod ou 1d100<=@self">
            <FormulaInput
              ariaLabel="Jet associé"
              kind="roll"
              system={system}
              selfId={field.id}
              value={field.roll ?? ''}
              onChange={(v) => set({ roll: v.trim() ? v : null })}
            />
          </Row>
        </>
      )}

      {(field.type === 'text' || field.type === 'longtext') && (
        <>
          <Row label="Format">
            <Select value={field.type} onChange={(e) => set({ type: e.target.value as 'text' | 'longtext' })}>
              <option value="text">Texte court</option>
              <option value="longtext">Texte long</option>
            </Select>
          </Row>
          <Row label="Par défaut">
            {field.type === 'longtext' ? (
              <Textarea value={field.default} onChange={(e) => set({ default: e.target.value })} />
            ) : (
              <Input value={field.default} onChange={(e) => set({ default: e.target.value })} />
            )}
          </Row>
        </>
      )}

      {field.type === 'boolean' && (
        <label className="flex items-center gap-2 text-sm text-vellum-200">
          <input
            type="checkbox"
            className="accent-wax-500"
            checked={field.default}
            onChange={(e) => set({ default: e.target.checked })}
          />
          Coché par défaut
        </label>
      )}

      {field.type === 'select' && (
        <Row
          label="Options"
          group
          hint="Une valeur numérique (ex. « 2 ») devient utilisable dans les formules."
        >
          <div className="flex flex-col gap-1.5">
            {field.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`default-${field.id}`}
                  checked={field.default === o.value}
                  onChange={() => set({ default: o.value })}
                  title="Valeur par défaut"
                  className="accent-wax-500"
                />
                <Input
                  value={o.label}
                  aria-label={`Option ${i + 1}`}
                  className="h-9"
                  onChange={(e) => {
                    const label = e.target.value;
                    const value =
                      slugify(
                        label,
                        field.options.filter((_, j) => j !== i).map((x) => x.value),
                      ) || `option_${i + 1}`;
                    const options = field.options.map((x, j) =>
                      j === i ? { label, value: /^-?\d+$/.test(label.trim()) ? label.trim() : value } : x,
                    );
                    set({ options, default: field.default === o.value ? options[i]!.value : field.default });
                  }}
                />
                <button
                  type="button"
                  disabled={field.options.length <= 1}
                  onClick={() => {
                    const options = field.options.filter((_, j) => j !== i);
                    set({
                      options,
                      default: options.some((x) => x.value === field.default)
                        ? field.default
                        : options[0]!.value,
                    });
                  }}
                  className="p-1 text-vellum-400 hover:text-crimson-500 disabled:opacity-30"
                  aria-label="Supprimer l’option"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set({
                  options: [
                    ...field.options,
                    {
                      value: `option_${field.options.length + 1}`,
                      label: `Option ${field.options.length + 1}`,
                    },
                  ],
                })
              }
              className="flex w-fit items-center gap-1 text-xs text-vellum-300 hover:text-wax-300"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter une option
            </button>
          </div>
        </Row>
      )}

      {field.type === 'resource' && (
        <Row
          label="Maximum (nombre ou formule)"
          hint={`Expose @${field.id} (valeur actuelle) et @${field.id}.max`}
        >
          <FormulaInput
            ariaLabel="Maximum"
            kind="formula"
            system={system}
            value={field.max}
            onChange={(v) => set({ max: v })}
          />
        </Row>
      )}

      {field.type === 'formula' && (
        <>
          <Row label="Formule">
            <FormulaInput
              ariaLabel="Formule"
              kind="formula"
              system={system}
              value={field.formula}
              onChange={(v) => set({ formula: v })}
            />
          </Row>
          <Row label="Jet associé (optionnel)" hint="Ex. 1d20 + @self">
            <FormulaInput
              ariaLabel="Jet associé"
              kind="roll"
              system={system}
              selfId={field.id}
              value={field.roll ?? ''}
              onChange={(v) => set({ roll: v.trim() ? v : null })}
            />
          </Row>
        </>
      )}

      {field.type === 'list' && (
        <>
          <Row label="Colonnes" group>
            <div className="flex flex-col gap-1.5">
              {field.columns.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    value={c.label}
                    aria-label={`Nom de la colonne ${i + 1}`}
                    className="h-9"
                    onChange={(e) => {
                      const label = e.target.value;
                      const columns = field.columns.map(
                        (x, j): ListColumn =>
                          j === i
                            ? {
                                ...x,
                                label,
                                id: slugify(
                                  label,
                                  field.columns.filter((_, k) => k !== i).map((y) => y.id),
                                ),
                              }
                            : x,
                      );
                      set({ columns });
                    }}
                  />
                  <Select
                    value={c.type}
                    aria-label={`Type de la colonne ${i + 1}`}
                    className="h-9 w-32"
                    onChange={(e) =>
                      set({
                        columns: field.columns.map((x, j) =>
                          j === i ? { ...x, type: e.target.value as ListColumn['type'] } : x,
                        ),
                      })
                    }
                  >
                    <option value="text">Texte</option>
                    <option value="number">Nombre</option>
                    <option value="boolean">Case</option>
                  </Select>
                  <span className="w-24 truncate font-mono text-[10px] text-vellum-400">@row.{c.id}</span>
                  <button
                    type="button"
                    disabled={field.columns.length <= 1}
                    onClick={() => set({ columns: field.columns.filter((_, j) => j !== i) })}
                    className="p-1 text-vellum-400 hover:text-crimson-500 disabled:opacity-30"
                    aria-label="Supprimer la colonne"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  set({
                    columns: [
                      ...field.columns,
                      {
                        id: slugify(
                          'Colonne',
                          field.columns.map((c) => c.id),
                        ),
                        label: 'Colonne',
                        type: 'number',
                      },
                    ],
                  })
                }
                className="flex w-fit items-center gap-1 text-xs text-vellum-300 hover:text-wax-300"
              >
                <Plus className="h-3.5 w-3.5" /> Ajouter une colonne
              </button>
            </div>
          </Row>
          <Row label="Jet d’une ligne (optionnel)" hint="Ex. 1d20 + @row.bonus">
            <FormulaInput
              ariaLabel="Jet de ligne"
              kind="roll"
              system={system}
              extraRefs={field.columns.filter((c) => c.type !== 'text').map((c) => `row.${c.id}`)}
              value={field.roll ?? ''}
              onChange={(v) => set({ roll: v.trim() ? v : null })}
            />
          </Row>
        </>
      )}
    </div>
  );
}

export function FieldsEditor({
  system,
  mutate,
  issuesByPath,
}: {
  system: RuleSystem;
  mutate: (fn: (s: RuleSystem) => void) => void;
  issuesByPath: Map<string, string[]>;
}) {
  const [selected, setSelected] = useState<string | null>(system.fields[0]?.id ?? null);
  const index = system.fields.findIndex((f) => f.id === selected);
  const field = index >= 0 ? system.fields[index] : null;

  const add = (type: FieldType) => {
    const f = newField(
      type,
      system.fields.map((x) => x.id),
    );
    mutate((s) => {
      s.fields.push(f);
      // Place le champ dans la premiere section de la fiche pour qu'il soit visible tout de suite
      const sec = s.layout.tabs[0]?.sections[0];
      if (sec) sec.fieldIds.push(f.id);
    });
    setSelected(f.id);
  };

  const remove = (id: string) =>
    mutate((s) => {
      s.fields = s.fields.filter((f) => f.id !== id);
      for (const t of s.layout.tabs)
        for (const sec of t.sections) sec.fieldIds = sec.fieldIds.filter((x) => x !== id);
      for (const st of s.creation.steps) st.fieldIds = st.fieldIds.filter((x) => x !== id);
      if (s.creation.abilities)
        s.creation.abilities.fieldIds = s.creation.abilities.fieldIds.filter((x) => x !== id);
      if (s.tokenBar === id) s.tokenBar = null;
    });

  const replace = (oldId: string, next: FieldDef) =>
    mutate((s) => {
      const i = s.fields.findIndex((f) => f.id === oldId);
      if (i < 0) return;
      s.fields[i] = next;
      if (next.id !== oldId) {
        // Renommage : on suit la reference partout
        const swap = (ids: string[]) => ids.map((x) => (x === oldId ? next.id : x));
        for (const t of s.layout.tabs) for (const sec of t.sections) sec.fieldIds = swap(sec.fieldIds);
        for (const st of s.creation.steps) st.fieldIds = swap(st.fieldIds);
        if (s.creation.abilities) s.creation.abilities.fieldIds = swap(s.creation.abilities.fieldIds);
        if (s.tokenBar === oldId) s.tokenBar = next.id;
        const re = new RegExp(`@${oldId}\\b`, 'g');
        const fix = (e: string | null) => (e ? e.replace(re, `@${next.id}`) : e);
        for (const f of s.fields) {
          if (f.type === 'number') {
            f.modifier = fix(f.modifier);
            f.roll = fix(f.roll);
          }
          if (f.type === 'formula') {
            f.formula = fix(f.formula) ?? '';
            f.roll = fix(f.roll);
          }
          if (f.type === 'resource') f.max = fix(f.max) ?? '';
          if (f.type === 'list') f.roll = fix(f.roll);
        }
        for (const r of s.rolls) r.expression = fix(r.expression) ?? '';
      }
    });

  const move = (i: number, d: -1 | 1) =>
    mutate((s) => {
      const j = i + d;
      if (j < 0 || j >= s.fields.length) return;
      [s.fields[i], s.fields[j]] = [s.fields[j]!, s.fields[i]!];
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <div className="flex flex-col gap-3">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />}>
              Ajouter un champ
            </Button>
          </MenuTrigger>
          <MenuContent align="start">
            {FIELD_TYPES.filter((t) => t !== 'longtext').map((t) => {
              const Icon = FIELD_ICONS[t];
              return (
                <MenuItem key={t} icon={<Icon />} onSelect={() => add(t)}>
                  {FIELD_TYPE_LABELS[t]}
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
        <ul className="flex flex-col">
          {system.fields.map((f, i) => {
            const Icon = FIELD_ICONS[f.type];
            const problems = issuesByPath.get(f.id);
            return (
              <li
                key={f.id}
                className={cn(
                  'group flex items-center gap-2 border-b border-night-800 px-2 py-2',
                  selected === f.id
                    ? 'bg-night-800 shadow-[inset_2px_0_0_var(--color-wax-400)]'
                    : 'hover:bg-night-850',
                )}
              >
                <button
                  type="button"
                  onClick={() => setSelected(f.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Icon className="h-4 w-4 shrink-0 text-vellum-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-vellum-100">{f.label || 'Sans nom'}</span>
                    <span className="block truncate font-mono text-[10px] text-vellum-400">@{f.id}</span>
                  </span>
                  {problems && <Badge tone="crimson">{problems.length}</Badge>}
                </button>
                <span className="hidden gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    onClick={() => move(i, -1)}
                    className="p-0.5 text-vellum-400 hover:text-vellum-50"
                    aria-label="Monter"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    className="p-0.5 text-vellum-400 hover:text-vellum-50"
                    aria-label="Descendre"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {system.fields.length === 0 && (
          <p className="text-sm text-vellum-400">Aucun champ. Commence par ajouter des caractéristiques.</p>
        )}
      </div>

      <div>
        {field ? (
          <div className="panel panel-ornate flex flex-col gap-5 p-6 [--cut:18px]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <List className="h-4 w-4 text-wax-400" />
                <span className="label-mono text-wax-400">{FIELD_TYPE_LABELS[field.type]}</span>
              </div>
              <Button
                size="sm"
                variant="danger"
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  remove(field.id);
                  setSelected(system.fields[index + 1]?.id ?? system.fields[index - 1]?.id ?? null);
                }}
              >
                Supprimer
              </Button>
            </div>
            {issuesByPath.get(field.id)?.map((m) => (
              <p key={m} className="hatch border border-crimson-500/40 px-3 py-2 text-xs text-crimson-500">
                {m}
              </p>
            ))}
            <FieldForm
              key={field.id}
              field={field}
              system={system}
              idTaken={(id) => system.fields.some((f) => f.id === id)}
              onChange={(next) => {
                replace(field.id, next);
                if (next.id !== field.id) setSelected(next.id);
              }}
            />
          </div>
        ) : (
          <p className="text-sm text-vellum-400">Sélectionne un champ pour le modifier.</p>
        )}
      </div>
    </div>
  );
}
