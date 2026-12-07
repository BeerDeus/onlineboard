import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-8 w-8', className)} aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6d58a" />
          <stop offset="1" stopColor="#a8741b" />
        </linearGradient>
      </defs>
      <path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="#13110f" stroke="url(#logo-g)" strokeWidth="3" />
      <path d="M32 14 47 40H17z" fill="none" stroke="url(#logo-g)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M32 14v12M17 40l15-14 15 14" stroke="url(#logo-g)" strokeWidth="2" fill="none" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-lg font-bold tracking-wider gold-text">OnlineBoard</span>
    </span>
  );
}
