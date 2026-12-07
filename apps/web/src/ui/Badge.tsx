import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const TONES = {
  gold: 'bg-gold-500/15 text-gold-300 border-gold-500/30',
  arcane: 'bg-arcane-400/15 text-arcane-400 border-arcane-400/30',
  moss: 'bg-moss-400/15 text-moss-400 border-moss-400/30',
  ember: 'bg-ember-500/15 text-ember-500 border-ember-500/30',
  neutral: 'bg-ink-800 text-ink-300 border-ink-700',
} as const;

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap uppercase',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
