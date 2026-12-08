import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';

export interface RailItem {
  to: string;
  label: string;
  icon?: ReactNode;
  end?: boolean;
  hidden?: boolean;
  meta?: string;
}

/** Navigation numerotee façon index d'atlas (verticale sur grand ecran, horizontale sur mobile). */
export function RailNav({ items }: { items: RailItem[] }) {
  const visible = items.filter((t) => !t.hidden);
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto lg:mx-0 lg:flex-col lg:gap-0">
      {visible.map((t, i) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              'group flex shrink-0 items-center gap-3 px-3 py-2.5 text-sm whitespace-nowrap transition-colors lg:border-l lg:py-3',
              isActive
                ? 'text-vellum-50 lg:border-wax-400 lg:bg-gradient-to-r lg:from-wax-500/10 lg:to-transparent'
                : 'text-vellum-400 hover:text-vellum-100 lg:border-night-700 lg:hover:border-vellum-400',
            )
          }
        >
          {({ isActive }) => (
            <>
              <span className={cn('font-mono text-[11px]', isActive ? 'text-wax-400' : 'text-vellum-400')}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="flex-1">{t.label}</span>
              {t.meta && <span className="font-mono text-[11px] text-vellum-400">{t.meta}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
