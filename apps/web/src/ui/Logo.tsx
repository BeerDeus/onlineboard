import { cn } from '@/lib/cn';

/** Marque : de a 20 faces stylise dans une rose des vents. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-8 w-8', className)} aria-hidden="true">
      <path d="M32 2 36 28 62 32 36 36 32 62 28 36 2 32 28 28Z" fill="var(--color-night-700)" />
      <path
        d="M32 12 49 22v20L32 52 15 42V22Z"
        fill="var(--color-night-950)"
        stroke="var(--color-vellum-100)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M32 12 40 36H24ZM24 36 15 22M40 36l9-14M24 36l8 16 8-16"
        fill="none"
        stroke="var(--color-vellum-100)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="27" r="3.2" fill="var(--color-wax-500)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-[21px] leading-none text-vellum-50 italic [font-variation-settings:'SOFT'_100,'WONK'_1]">
        Online<span className="text-wax-400 not-italic">·</span>Board
      </span>
    </span>
  );
}
