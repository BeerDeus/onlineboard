/**
 * Planning de sessions : invitation d'agenda (.ics), niveau de rappel, brouillon de résumé
 * à partir du chat, répartition d'XP.
 */

// ---------- iCalendar ----------

const pad = (n: number) => String(n).padStart(2, '0');
/** Date UTC au format iCalendar (20261208T190000Z). */
export function icsDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(
    d.getUTCMinutes(),
  )}${pad(d.getUTCSeconds())}Z`;
}

/** Échappement RFC 5545 des textes. */
export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Replie les lignes à 75 octets (continuation par une espace). */
/** Taille UTF-8 d'une chaîne (sans dépendre de TextEncoder). */
export function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

export function icsFold(line: string): string {
  if (utf8Length(line) <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = utf8Length(ch);
    const limit = out.length === 0 ? 75 : 74;
    if (size + n > limit) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

export interface IcsEvent {
  uid: string;
  title: string;
  start: number;
  durationMin: number;
  description?: string;
  url?: string;
  /** Rappels en minutes avant le début. */
  alarms?: number[];
  now?: number;
}

export function buildIcs(e: IcsEvent): string {
  const end = e.start + Math.max(15, e.durationMin) * 60000;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OnlineBoard//Sessions//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${icsDate(e.now ?? Date.now())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(e.title)}`,
  ];
  if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
  if (e.url) lines.push(`URL:${e.url}`);
  for (const m of e.alarms ?? [24 * 60, 60]) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEscape(e.title)}`,
      `TRIGGER:-PT${Math.round(m)}M`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(icsFold).join('\r\n')}\r\n`;
}

// ---------- Rappels ----------

export type ReminderLevel = 'now' | 'soon' | 'today' | 'week';

/**
 * Niveau de rappel d'une session prévue à `at` : `now` (commencée depuis moins de 3 h),
 * `soon` (< 1 h), `today` (< 24 h), `week` (< 7 j), sinon null.
 */
export function reminderLevel(now: number, at: number | null): ReminderLevel | null {
  if (at == null) return null;
  const d = at - now;
  if (d < -3 * 3600_000) return null;
  if (d <= 0) return 'now';
  if (d < 3600_000) return 'soon';
  if (d < 24 * 3600_000) return 'today';
  if (d < 7 * 24 * 3600_000) return 'week';
  return null;
}

/** Prochaine session planifiée (la plus proche, encore pertinente) parmi une liste. */
export function nextPlanned<T extends { status: string; at: number | null }>(
  list: T[],
  now: number,
): T | null {
  return (
    list
      .filter((s) => s.status === 'planned' && s.at != null && s.at > now - 12 * 3600_000)
      .sort((a, b) => (a.at as number) - (b.at as number))[0] ?? null
  );
}

// ---------- Brouillon de résumé ----------

export interface SummaryMessage {
  authorName: string;
  kind: string;
  text: string;
  title?: string;
  roll: { expression: string; total: number; crit: 'success' | 'failure' | null } | null;
  /** Public uniquement (les chuchotements ne vont pas dans la chronique). */
  public: boolean;
  isGM: boolean;
  at: number;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Brouillon de chronique à partir du chat de la session : moments marquants (critiques,
 * tirages de tables), récit du MJ, puis paroles des joueurs. Le MJ le retouche ensuite.
 */
export function draftSummary(messages: SummaryMessage[]): string {
  const pub = messages.filter((m) => m.public).sort((a, b) => a.at - b.at);
  const highlights: string[] = [];
  const narration: string[] = [];
  const voices: string[] = [];
  for (const m of pub) {
    const label = m.text.trim();
    if (m.roll?.crit) {
      const what = label ? ` (${clip(label, 60)})` : '';
      const verdict = m.roll.crit === 'success' ? 'réussite critique' : 'échec critique';
      highlights.push(`- **${m.authorName}** : ${verdict}${what}, ${m.roll.total}`);
    } else if (m.kind === 'draw' && m.title) {
      highlights.push(`- ${m.title} : ${clip(label, 120)}`);
    } else if ((m.kind === 'text' || m.kind === 'system') && label) {
      if (m.isGM || m.kind === 'system') narration.push(`- ${clip(label, 200)}`);
      else voices.push(`- **${m.authorName}** : ${clip(label, 160)}`);
    }
  }
  // Le titre et la date figurent déjà en tête de la chronique
  const out: string[] = [];
  const section = (title: string, lines: string[], max: number) => {
    if (!lines.length) return;
    out.push(`### ${title}`, '', ...lines.slice(-max), '');
  };
  section('Moments marquants', highlights, 12);
  section('Récit', narration, 20);
  section('À la table', voices, 12);
  if (out.length === 0) out.push('_Rien de notable dans le chat : raconte la session ici._', '');
  return out.join('\n').trim();
}

// ---------- XP ----------

/** Applique une attribution d'XP à une valeur de fiche (nombre ou vide). */
export function addXp(current: unknown, amount: number): number {
  const base = typeof current === 'number' && Number.isFinite(current) ? current : Number(current) || 0;
  return Math.max(0, Math.round(base + amount));
}
