import type { TimestampLike } from '@onlineboard/shared';

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

export function relativeTime(ts: TimestampLike | null | undefined): string {
  if (!ts) return 'à l’instant';
  const diff = (ts.toMillis() - Date.now()) / 1000;
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return 'à l’instant';
}

export function formatDate(ts: TimestampLike | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts.toMillis()).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

/** Couleur stable derivee d'une chaine (pour avatars / couvertures sans image). */
export function hueFrom(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}
