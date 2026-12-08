import {
  bindSelf,
  type CharacterData,
  type ComputedSheet,
  computeSheet,
  emptyRow,
  type FieldDef,
  type ListField,
  type ListRow,
  type RuleSystem,
} from '@onlineboard/engine';
import { Dices, Minus, Plus, Trash2 } from 'lucide-react';
import { nanoid } from 'nanoid';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/ui/Avatar';
import type { SheetRollRequest } from './api';

export interface SheetProps {
  system: RuleSystem;
  name: string;
  portraitUrl?: string | null;
  subtitle?: ReactNode;
  data: CharacterData;
  /** Le champ peut-il etre modifie par l'utilisateur courant ? */
  canEdit: (field: FieldDef) => boolean;
  onChange?: (fieldId: string, value: unknown) => void;
  onRoll?: (req: SheetRollRequest, e: { secret: boolean }) => void;
  isGM: boolean;
  compact?: boolean;
  headerExtra?: ReactNode;
  /** Onglets supplementaires (ex. le sac), ajoutes apres ceux du systeme. */
  extraTabs?: Array<{ id: string; title: string; content: ReactNode }>;
}

const signed = (n: number) => (n >= 0 ? `+${n}` : String(n));

function RollButton({ onClick, title }: { onClick: (secret: boolean) => void; title: string }) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.shiftKey)}
      title={`${title} — Maj+clic : jet secret`}
      aria-label={title}
      className="cut-sm flex h-7 w-7 shrink-0 items-center justify-center bg-night-800 text-wax-400 transition-colors hover:bg-wax-500 hover:text-vellum-50"
    >
      <Dices className="h-3.5 w-3.5" />
    </button>
  );
}

/** Champ texte / nombre qui valide a la sortie (evite une ecriture par frappe). */
function CommitInput({
  value,
  onCommit,
  type = 'text',
  className,
  ariaLabel,
  multiline,
}: {
  value: string | number;
  onCommit: (v: string) => void;
  type?: 'text' | 'number';
  className?: string;
  ariaLabel: string;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    if (draft !== String(value)) onCommit(draft);
  };
  const cls = cn(
    'w-full bg-night-950/40 px-2 text-vellum-50 shadow-[inset_0_-1px_0_var(--color-night-600)] outline-none focus:bg-night-950/80 focus:shadow-[inset_0_-2px_0_var(--color-wax-400)]',
    className,
  );
  if (multiline) {
    return (
      <textarea
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        rows={4}
        className={cn(cls, 'resize-y py-2 text-sm leading-relaxed')}
      />
    );
  }
  return (
    <input
      aria-label={ariaLabel}
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      className={cls}
    />
  );
}

function FieldBlock({
  field,
  data,
  computed,
  editable,
  onChange,
  onRoll,
  compact,
}: {
  field: FieldDef;
  data: CharacterData;
  computed: ComputedSheet;
  editable: boolean;
  onChange?: (id: string, v: unknown) => void;
  onRoll?: SheetProps['onRoll'];
  compact?: boolean;
}) {
  const err =
    computed.errors[field.id] ?? computed.errors[`${field.id}.mod`] ?? computed.errors[`${field.id}.max`];
  const label = (
    <span className="label-mono block truncate text-[10px]" title={field.description || field.label}>
      {field.label}
    </span>
  );
  const set = (v: unknown) => onChange?.(field.id, v);

  switch (field.type) {
    case 'number': {
      const v = computed.numbers[field.id] ?? field.default;
      const mod = field.modifier ? computed.numbers[`${field.id}.mod`] : undefined;
      return (
        <div className="panel flex flex-col gap-1 px-3 py-2.5 [--cut:10px]">
          {label}
          <div className="flex items-end justify-between gap-2">
            {editable ? (
              <CommitInput
                ariaLabel={field.label}
                type="number"
                value={v}
                onCommit={(s) => set(Number(s) || 0)}
                className={cn('h-9 font-display text-2xl', compact && 'text-xl')}
              />
            ) : (
              <span
                className={cn('font-display leading-none text-vellum-50', compact ? 'text-2xl' : 'text-3xl')}
              >
                {v}
              </span>
            )}
            {mod !== undefined && (
              <span className="cut-sm bg-night-800 px-1.5 py-0.5 font-mono text-sm text-wax-300">
                {signed(mod)}
              </span>
            )}
            {field.roll && onRoll && (
              <RollButton
                title={`Jet de ${field.label}`}
                onClick={(secret) =>
                  onRoll({ expression: bindSelf(field.roll!, field.id), label: field.label }, { secret })
                }
              />
            )}
          </div>
          {err && <span className="text-[10px] text-crimson-500">{err}</span>}
        </div>
      );
    }
    case 'formula': {
      const v = computed.numbers[field.id];
      return (
        <div className="panel flex flex-col gap-1 px-3 py-2.5 [--cut:10px] [--fill:rgb(19_28_25/0.9)]">
          {label}
          <div className="flex items-end justify-between gap-2">
            <span
              className={cn('font-display leading-none text-vellum-50', compact ? 'text-2xl' : 'text-3xl')}
            >
              {v ?? '—'}
            </span>
            {field.roll && onRoll && (
              <RollButton
                title={`Jet de ${field.label}`}
                onClick={(secret) =>
                  onRoll({ expression: bindSelf(field.roll!, field.id), label: field.label }, { secret })
                }
              />
            )}
          </div>
          {err && <span className="text-[10px] text-crimson-500">{err}</span>}
        </div>
      );
    }
    case 'resource':
      return (
        <ResourceBlock
          field={field}
          computed={computed}
          editable={editable}
          label={label}
          err={err}
          onSet={set}
        />
      );
    case 'text':
    case 'longtext': {
      const v = typeof data[field.id] === 'string' ? (data[field.id] as string) : field.default;
      return (
        <div className={cn('flex flex-col gap-1', field.type === 'longtext' && 'col-span-full')}>
          {label}
          {editable ? (
            <CommitInput
              ariaLabel={field.label}
              value={v}
              onCommit={set}
              multiline={field.type === 'longtext'}
              className="h-9 text-sm"
            />
          ) : (
            <p
              className={cn(
                'text-sm text-vellum-100',
                field.type === 'longtext' && 'whitespace-pre-wrap leading-relaxed',
              )}
            >
              {v || '—'}
            </p>
          )}
        </div>
      );
    }
    case 'boolean': {
      const v = typeof data[field.id] === 'boolean' ? (data[field.id] as boolean) : field.default;
      return (
        <label
          className={cn('flex items-center gap-2 py-1 text-sm text-vellum-100', editable && 'cursor-pointer')}
        >
          <input
            type="checkbox"
            checked={v}
            disabled={!editable}
            onChange={(e) => set(e.target.checked)}
            className="h-4 w-4 accent-wax-500"
          />
          {field.label}
        </label>
      );
    }
    case 'select': {
      const v = typeof data[field.id] === 'string' ? (data[field.id] as string) : field.default;
      const opt = field.options.find((o) => o.value === v);
      return (
        <div className="flex flex-col gap-1">
          {label}
          {editable ? (
            <select
              aria-label={field.label}
              value={v}
              onChange={(e) => set(e.target.value)}
              className="h-9 bg-night-950/40 px-2 text-sm text-vellum-50 shadow-[inset_0_-1px_0_var(--color-night-600)] outline-none [&>option]:bg-night-900"
            >
              {field.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-vellum-100">{opt?.label ?? '—'}</p>
          )}
        </div>
      );
    }
    case 'list':
      return <ListBlock field={field} data={data} editable={editable} onChange={set} onRoll={onRoll} />;
  }
}

/** Ressource avec +/- : les clics rapides s'additionnent (valeur locale jusqu'au retour serveur). */
function ResourceBlock({
  field,
  computed,
  editable,
  label,
  err,
  onSet,
}: {
  field: FieldDef;
  computed: ComputedSheet;
  editable: boolean;
  label: ReactNode;
  err?: string;
  onSet: (v: unknown) => void;
}) {
  const server = computed.numbers[field.id] ?? 0;
  const max = computed.numbers[`${field.id}.max`] ?? 0;
  const [local, setLocal] = useState<number | null>(null);
  useEffect(() => {
    if (local !== null && server === local) setLocal(null);
  }, [server, local]);
  const v = local ?? server;
  const adjust = (d: number) => {
    const next = v + d;
    setLocal(next);
    onSet(next);
  };
  const ratio = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0;
  const color = ratio > 0.5 ? 'bg-verdigris-400' : ratio > 0.25 ? 'bg-ochre-400' : 'bg-crimson-500';
  return (
    <div className="panel flex flex-col gap-1.5 px-3 py-2.5 [--cut:10px]">
      {label}
      <div className="flex items-center gap-2">
        {editable && (
          <button
            type="button"
            onClick={() => adjust(-1)}
            className="p-1 text-vellum-400 hover:text-vellum-50"
            aria-label={`Retirer 1 ${field.label}`}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        )}
        <span className="font-display text-2xl leading-none text-vellum-50 tabular-nums">{v}</span>
        <span className="font-mono text-xs text-vellum-400">/ {max}</span>
        {editable && (
          <button
            type="button"
            onClick={() => adjust(1)}
            className="p-1 text-vellum-400 hover:text-vellum-50"
            aria-label={`Ajouter 1 ${field.label}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="h-1.5 bg-night-950">
        <div className={cn('h-full transition-[width]', color)} style={{ width: `${ratio * 100}%` }} />
      </div>
      {err && <span className="text-[10px] text-crimson-500">{err}</span>}
    </div>
  );
}

function ListBlock({
  field,
  data,
  editable,
  onChange,
  onRoll,
}: {
  field: ListField;
  data: CharacterData;
  editable: boolean;
  onChange: (v: unknown) => void;
  onRoll?: SheetProps['onRoll'];
}) {
  const rows = (Array.isArray(data[field.id]) ? data[field.id] : []) as ListRow[];
  const setRow = (i: number, col: string, v: string | number | boolean) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [col]: v } : r)));
  return (
    <div className="col-span-full flex flex-col gap-2">
      <span className="label-mono text-[10px]">{field.label}</span>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-night-700 text-left">
            {field.columns.map((c) => (
              <th
                key={c.id}
                className={cn(
                  'pb-1.5 font-mono text-[10px] font-normal text-vellum-400 uppercase',
                  c.type !== 'text' && 'w-20 text-center',
                )}
              >
                {c.label}
              </th>
            ))}
            <th className="w-16" />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={field.columns.length + 1} className="py-3 text-center text-xs text-vellum-400">
                Vide
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={r.id} className="border-b border-night-800">
              {field.columns.map((c) => (
                <td key={c.id} className={cn('py-1 pr-2', c.type !== 'text' && 'text-center')}>
                  {c.type === 'boolean' ? (
                    <input
                      type="checkbox"
                      aria-label={c.label}
                      disabled={!editable}
                      checked={!!r[c.id]}
                      onChange={(e) => setRow(i, c.id, e.target.checked)}
                      className="accent-wax-500"
                    />
                  ) : editable ? (
                    <CommitInput
                      ariaLabel={c.label}
                      type={c.type === 'number' ? 'number' : 'text'}
                      value={(r[c.id] as string | number) ?? ''}
                      onCommit={(s) => setRow(i, c.id, c.type === 'number' ? Number(s) || 0 : s)}
                      className={cn('h-8 text-sm', c.type === 'number' && 'text-center font-mono')}
                    />
                  ) : (
                    <span className={cn('text-vellum-100', c.type === 'number' && 'font-mono')}>
                      {String(r[c.id] ?? '')}
                    </span>
                  )}
                </td>
              ))}
              <td className="py-1">
                <div className="flex justify-end gap-1">
                  {field.roll && onRoll && (
                    <RollButton
                      title={`Jet : ${String(r[field.columns[0]?.id ?? ''] ?? '')}`}
                      onClick={(secret) =>
                        onRoll(
                          {
                            expression: field.roll!,
                            label: String(r[field.columns[0]?.id ?? ''] || field.label),
                            row: { field, row: r },
                          },
                          { secret },
                        )
                      }
                    />
                  )}
                  {editable && (
                    <button
                      type="button"
                      onClick={() => onChange(rows.filter((_, j) => j !== i))}
                      className="p-1 text-vellum-400 hover:text-crimson-500"
                      aria-label="Supprimer la ligne"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <button
          type="button"
          onClick={() => onChange([...rows, emptyRow(field, nanoid(8))])}
          className="flex w-fit items-center gap-1 text-xs text-vellum-300 hover:text-wax-300"
        >
          <Plus className="h-3.5 w-3.5" /> Ajouter une ligne
        </button>
      )}
    </div>
  );
}

const COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
};

/** Fiche de personnage rendue selon la mise en page du systeme. */
export function CharacterSheet({
  system,
  name,
  portraitUrl,
  subtitle,
  data,
  canEdit,
  onChange,
  onRoll,
  isGM,
  compact,
  headerExtra,
  extraTabs = [],
}: SheetProps) {
  const computed = useMemo(() => computeSheet(system, data), [system, data]);
  const baseTabs = system.layout.tabs.length
    ? system.layout.tabs
    : [{ id: 'all', title: 'Fiche', sections: [] }];
  const tabs = [...baseTabs, ...extraTabs.map((t) => ({ id: `x:${t.id}`, title: t.title, sections: [] }))];
  const [tabId, setTabId] = useState(tabs[0]!.id);
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0]!;
  const fieldById = useMemo(() => new Map(system.fields.map((f) => [f.id, f])), [system.fields]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={name || '?'} src={portraitUrl} size={compact ? 52 : 72} color="var(--color-wax-500)" />
        <div className="min-w-0 flex-1">
          <h2 className={cn('truncate leading-tight text-vellum-50', compact ? 'text-2xl' : 'text-4xl')}>
            {name || 'Sans nom'}
          </h2>
          {subtitle && <div className="mt-1 text-sm text-vellum-400">{subtitle}</div>}
        </div>
        {headerExtra}
      </div>

      {system.rolls.length > 0 && onRoll && (
        <div className="flex flex-wrap gap-1.5">
          {system.rolls.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={(e) => onRoll({ expression: r.expression, label: r.label }, { secret: e.shiftKey })}
              className="cut-sm flex h-8 items-center gap-1.5 bg-night-800 px-3 text-xs text-vellum-100 hover:bg-wax-500 hover:text-vellum-50"
              title={`${r.expression} — Maj+clic : jet secret`}
            >
              <Dices className="h-3.5 w-3.5" /> {r.label}
            </button>
          ))}
        </div>
      )}

      {tabs.length > 1 && (
        <nav className="flex gap-5 border-b border-night-700">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTabId(t.id)}
              className={cn(
                '-mb-px border-b-2 pb-2 text-sm transition-colors',
                t.id === tab.id
                  ? 'border-wax-400 text-vellum-50'
                  : 'border-transparent text-vellum-400 hover:text-vellum-100',
              )}
            >
              {t.title}
            </button>
          ))}
        </nav>
      )}

      {tab.id.startsWith('x:') ? (
        extraTabs.find((t) => `x:${t.id}` === tab.id)?.content
      ) : (
        <div className="flex flex-col gap-5">
          {tab.sections.map((s) => {
            const fields = s.fieldIds
              .map((id) => fieldById.get(id))
              .filter((f): f is FieldDef => !!f && (isGM || !f.gmOnly));
            if (!fields.length) return null;
            return (
              <section key={s.id} className="flex flex-col gap-2.5">
                {s.title && <h3 className="font-display text-lg text-wax-300 italic">{s.title}</h3>}
                <div className={cn('grid gap-2.5', COLS[compact ? Math.min(s.columns, 2) : s.columns])}>
                  {fields.map((f) => (
                    <FieldBlock
                      key={f.id}
                      field={f}
                      data={data}
                      computed={computed}
                      editable={!!onChange && canEdit(f)}
                      onChange={onChange}
                      onRoll={onRoll}
                      compact={compact}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          {tab.sections.length === 0 && (
            <p className="text-sm text-vellum-400">
              La mise en page de la fiche est vide. Le MJ peut la composer dans les règles.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
