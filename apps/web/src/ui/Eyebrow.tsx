import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Sur-titre technique : « 02 — Bibliotheque ». */
export function Eyebrow({
  index,
  children,
  className,
}: {
  index?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn('label-mono flex items-center gap-2', className)}>
      {index && <span className="text-wax-400">{index}</span>}
      {index && <span className="h-px w-5 bg-night-600" />}
      <span>{children}</span>
    </p>
  );
}
