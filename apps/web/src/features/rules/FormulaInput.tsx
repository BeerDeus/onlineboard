import {
  collectRefs,
  computeSheet,
  hasDice,
  initialData,
  parse,
  type RuleSystem,
  referencePaths,
} from '@onlineboard/engine';
import { useMemo, useRef } from 'react';
import { cn } from '@/lib/cn';

/**
 * Saisie de formule / jet avec verification en direct :
 * syntaxe, references connues, (formules) absence de des, et apercu de la valeur.
 */
export function FormulaInput({
  value,
  onChange,
  system,
  kind,
  placeholder,
  selfId,
  extraRefs = [],
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  system: RuleSystem;
  /** formula : calcul sans des ; roll : jet de des */
  kind: 'formula' | 'roll';
  placeholder?: string;
  /** Pour @self dans les jets d'un champ. */
  selfId?: string;
  extraRefs?: string[];
  ariaLabel: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const paths = useMemo(() => [...referencePaths(system.fields)].sort(), [system.fields]);

  const status = useMemo(() => {
    if (!value.trim()) return null;
    const expr = selfId ? value.replace(/@self\b/g, `@${selfId}`) : value;
    try {
      const node = parse(expr);
      if (kind === 'formula' && hasDice(node))
        return { ok: false, text: 'Pas de dés dans une formule de fiche.' };
      const known = new Set([...paths, ...extraRefs]);
      const unknown = collectRefs(node).filter((r) => !known.has(r));
      if (unknown.length)
        return { ok: false, text: `Référence inconnue : ${unknown.map((u) => `@${u}`).join(', ')}` };
      if (kind === 'formula') {
        const sample = computeSheet(
          {
            fields: [
              ...system.fields.filter((f) => f.id !== '__preview'),
              {
                id: '__preview',
                label: '',
                description: '',
                playerEditable: false,
                gmOnly: false,
                type: 'formula',
                formula: expr,
                roll: null,
              },
            ],
          },
          initialData(system),
        );
        const err = sample.errors.__preview;
        return err
          ? { ok: false, text: err }
          : { ok: true, text: `= ${sample.numbers.__preview} (avec les valeurs par défaut)` };
      }
      return { ok: true, text: 'Jet valide' };
    } catch (e) {
      return { ok: false, text: e instanceof Error ? e.message : String(e) };
    }
  }, [value, system, kind, selfId, paths, extraRefs]);

  const insert = (ref: string) => {
    const el = input.current;
    const pos = el?.selectionStart ?? value.length;
    const next = `${value.slice(0, pos)}@${ref}${value.slice(pos)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el?.focus();
      const p = pos + ref.length + 1;
      el?.setSelectionRange(p, p);
    });
  };

  const suggestions = [
    ...(selfId
      ? [
          'self',
          ...(system.fields.some((f) => f.id === selfId && f.type === 'number' && f.modifier)
            ? ['self.mod']
            : []),
        ]
      : []),
    ...extraRefs,
    ...paths,
  ];

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={input}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className={cn(
          'h-10 w-full bg-night-950/60 px-3 font-mono text-sm text-vellum-50 outline-none placeholder:text-vellum-400/50',
          status && !status.ok
            ? 'shadow-[inset_0_-2px_0_var(--color-crimson-500)]'
            : 'shadow-[inset_0_-1px_0_var(--color-night-600)] focus:shadow-[inset_0_-2px_0_var(--color-wax-400)]',
        )}
      />
      {status && (
        <p className={cn('font-mono text-[11px]', status.ok ? 'text-verdigris-400' : 'text-crimson-500')}>
          {status.text}
        </p>
      )}
      <div className="flex max-h-16 flex-wrap gap-1 overflow-y-auto">
        {suggestions.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => insert(r)}
            className="bg-night-800 px-1.5 py-0.5 font-mono text-[10px] text-vellum-300 hover:bg-night-700 hover:text-vellum-50"
          >
            @{r}
          </button>
        ))}
      </div>
    </div>
  );
}
