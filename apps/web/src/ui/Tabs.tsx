import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';

export function TabLinks({
  tabs,
}: {
  tabs: Array<{ to: string; label: string; end?: boolean; hidden?: boolean }>;
}) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-ink-700/70">
      {tabs
        .filter((t) => !t.hidden)
        .map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-4 py-2.5 text-sm whitespace-nowrap transition-colors',
                isActive
                  ? 'border-gold-400 text-gold-300'
                  : 'border-transparent text-ink-400 hover:border-ink-600 hover:text-ink-100',
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
    </nav>
  );
}
