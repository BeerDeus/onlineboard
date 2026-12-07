import type { ReactNode } from 'react';
import { Eyebrow } from './Eyebrow';

export function PageHeader({
  index,
  eyebrow,
  title,
  description,
  actions,
}: {
  index?: string;
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <Eyebrow index={index}>{eyebrow}</Eyebrow>
        <h2 className="mt-3 text-4xl leading-none text-vellum-50">{title}</h2>
        {description && (
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-vellum-400">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}
