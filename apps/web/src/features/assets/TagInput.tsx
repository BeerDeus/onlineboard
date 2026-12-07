import { X } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

export function TagInput({
  value,
  onChange,
  max = 20,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  max?: number;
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
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-950/60 px-2 py-1.5 focus-within:border-gold-500/60">
      {value.map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1 rounded-full bg-ink-800 px-2 py-0.5 text-xs text-ink-100"
        >
          #{t}
          <button
            type="button"
            onClick={() => onChange(value.filter((x) => x !== t))}
            aria-label={`Retirer ${t}`}
          >
            <X className="h-3 w-3 text-ink-400 hover:text-ink-100" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        placeholder={value.length ? '' : 'carte, donjon, boss…'}
        className="min-w-24 flex-1 bg-transparent text-sm text-ink-100 outline-none placeholder:text-ink-400/70"
        aria-label="Ajouter un tag"
      />
    </div>
  );
}
