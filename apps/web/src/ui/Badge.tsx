import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const TONES = {
  wax: 'text-wax-400',
  lapis: 'text-lapis-400',
  verdigris: 'text-verdigris-400',
  ochre: 'text-ochre-400',
  crimson: 'text-crimson-500',
  neutral: 'text-vellum-300',
} as const;
export type Tone = keyof typeof TONES;

/** Tampon : double filet, mono majuscules. `tilt` l'incline comme un coup de tampon. */
export function Badge({
  tone = 'neutral',
  tilt,
  children,
  className,
}: {
  tone?: Tone;
  tilt?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-[3px] font-mono text-[10px] leading-none font-medium tracking-[0.12em] whitespace-nowrap uppercase',
        'shadow-[inset_0_0_0_1px_currentColor,inset_0_0_0_2px_var(--color-night-950),inset_0_0_0_3px_currentColor]',
        'bg-night-950/70',
        tilt && '-rotate-3',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
