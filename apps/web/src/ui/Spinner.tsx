import { cn } from '@/lib/cn';

/** Rose des vents qui tourne. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cn('animate-spin [animation-duration:1.6s]', className ?? 'h-5 w-5')}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 1 14 10 23 12 14 14 12 23 10 14 1 12 10 10Z" fill="currentColor" opacity="0.9" />
      <circle cx="12" cy="12" r="2" fill="var(--color-night-950)" />
    </svg>
  );
}

export function FullPageSpinner({ label }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[50vh] flex-col items-center justify-center gap-4 text-wax-400">
      <Spinner className="h-9 w-9" />
      {label && <p className="label-mono">{label}</p>}
    </div>
  );
}
