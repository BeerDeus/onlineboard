import { X } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

export function TagInput({
  value,
  onChange,
  max = 20,
  label = 'Ajouter un tag',
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  max?: number;
  label?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim().toLowerCase().slice(0, 30);
    if (t && !value.includes(t) && value.length < max) onChange([...value, t]);
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 border border-night-700 bg-night-950/60 px-2 py-1.5 focus-within:border-wax-500/60">
      {value.map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1 bg-night-800 px-2 py-0.5 text-xs text-vellum-100"
        >
          #{t}
          <button
            type="button"
            onClick={() => onChange(value.filter((x) => x !== t))}
            aria-label={`Retirer ${t}`}
          >
            <X className="h-3 w-3 text-vellum-400 hover:text-vellum-100" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        placeholder={value.length ? '' : 'carte, donjon, boss…'}
        className="min-w-24 flex-1 bg-transparent text-sm text-vellum-100 outline-none placeholder:text-vellum-400/70"
        aria-label={label}
      />
    </div>
  );
}
