import { Fragment } from 'react';
import { cn } from '@/lib/cn';
import type { Countdown } from './useCountdown';

/** Compte a rebours typographique : grands chiffres, separateurs, legendes mono. */
export function CountdownDisplay({ cd, size = 'md' }: { cd: Countdown; size?: 'md' | 'xl' }) {
  const units: Array<[number, string]> = [
    ...(cd.days > 0 ? ([[cd.days, 'jours']] as Array<[number, string]>) : []),
    [cd.hours, 'heures'],
    [cd.minutes, 'minutes'],
    [cd.seconds, 'secondes'],
  ];
  return (
    <div className="flex items-start" role="timer" aria-live="off">
      {units.map(([v, label], i) => (
        <Fragment key={label}>
          {i > 0 && (
            <span
              className={cn(
                'font-display text-night-500',
                size === 'xl'
                  ? 'px-2 text-6xl leading-none sm:px-4 sm:text-8xl'
                  : 'px-1.5 text-4xl leading-none',
              )}
            >
              :
            </span>
          )}
          <span className="flex flex-col items-center">
            <span
              className={cn(
                'font-display text-vellum-50 tabular-nums [font-variation-settings:"opsz"_144]',
                size === 'xl' ? 'text-6xl leading-none sm:text-8xl' : 'text-4xl leading-none',
              )}
            >
              {String(v).padStart(2, '0')}
            </span>
            <span className="label-mono mt-2 text-[9px]">{label}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}
