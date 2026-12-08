import { describe, expect, it } from 'vitest';
import {
  addXp,
  buildIcs,
  draftSummary,
  icsDate,
  icsEscape,
  icsFold,
  nextPlanned,
  reminderLevel,
  type SummaryMessage,
  utf8Length,
} from './sessions';

const H = 3600_000;

describe('iCalendar', () => {
  it('dates UTC et échappement', () => {
    expect(icsDate(Date.UTC(2026, 11, 8, 19, 5, 0))).toBe('20261208T190500Z');
    expect(icsEscape('a,b;c\\d\nfin')).toBe('a\\,b\\;c\\\\d\\nfin');
  });
  it('replie les lignes longues sans couper un caractère', () => {
    const line = `SUMMARY:${'é'.repeat(60)}`;
    const folded = icsFold(line);
    for (const l of folded.split('\r\n')) expect(utf8Length(l)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });
  it('événement avec rappels', () => {
    const ics = buildIcs({
      uid: 's1@onlineboard',
      title: 'Session 3, la crypte',
      start: Date.UTC(2026, 11, 12, 19, 0),
      durationMin: 180,
      url: 'https://jdr.manaorbit.app/play/c1',
      now: Date.UTC(2026, 11, 8),
    });
    expect(ics).toContain('DTSTART:20261212T190000Z');
    expect(ics).toContain('DTEND:20261212T220000Z');
    expect(ics).toContain('SUMMARY:Session 3\\, la crypte');
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).toContain('TRIGGER:-PT1440M');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('rappels', () => {
  const now = Date.UTC(2026, 11, 8, 12);
  it('niveaux', () => {
    expect(reminderLevel(now, null)).toBeNull();
    expect(reminderLevel(now, now + 30 * 60000)).toBe('soon');
    expect(reminderLevel(now, now + 5 * H)).toBe('today');
    expect(reminderLevel(now, now + 3 * 24 * H)).toBe('week');
    expect(reminderLevel(now, now + 10 * 24 * H)).toBeNull();
    expect(reminderLevel(now, now - H)).toBe('now');
    expect(reminderLevel(now, now - 4 * H)).toBeNull();
  });
  it('prochaine session planifiée', () => {
    const list = [
      { id: 'a', status: 'planned', at: now + 5 * 24 * H },
      { id: 'b', status: 'planned', at: now + 2 * 24 * H },
      { id: 'c', status: 'done', at: now + H },
      { id: 'd', status: 'planned', at: now - 24 * H },
      { id: 'e', status: 'planned', at: null },
    ];
    expect(nextPlanned(list, now)?.id).toBe('b');
    expect(nextPlanned([], now)).toBeNull();
  });
});

describe('brouillon de résumé', () => {
  const msg = (over: Partial<SummaryMessage>): SummaryMessage => ({
    authorName: 'Ayla',
    kind: 'text',
    text: '',
    roll: null,
    public: true,
    isGM: false,
    at: 0,
    ...over,
  });
  it('critiques, récit du MJ, paroles, sans chuchotements', () => {
    const md = draftSummary([
      msg({
        at: 3,
        kind: 'roll',
        text: 'Lance rouillée',
        roll: { expression: '1d20+4', total: 24, crit: 'success' },
      }),
      msg({ at: 1, authorName: 'MJ', isGM: true, text: 'Vous entrez dans la crypte.' }),
      msg({ at: 2, text: 'Je regarde derrière la statue.' }),
      msg({ at: 4, text: 'secret', public: false }),
      msg({ at: 5, kind: 'roll', text: 'Discrétion', roll: { expression: '1d20', total: 9, crit: null } }),
      msg({ at: 6, kind: 'draw', title: 'Rencontres', text: 'Trois goules affamées' }),
    ]);
    expect(md.startsWith('### Moments marquants')).toBe(true);
    expect(md).toContain('**Ayla** : réussite critique (Lance rouillée), 24');
    expect(md).toContain('- Rencontres : Trois goules affamées');
    expect(md).toContain('### Récit\n\n- Vous entrez dans la crypte.');
    expect(md).toContain('**Ayla** : Je regarde derrière la statue.');
    expect(md).not.toContain('secret');
    expect(md).not.toContain('Discrétion');
  });
  it('chat vide', () => {
    expect(draftSummary([])).toContain('Rien de notable');
  });
});

it('XP ajoutée à la fiche', () => {
  expect(addXp(100, 50)).toBe(150);
  expect(addXp(undefined, 30)).toBe(30);
  expect(addXp('12', 3)).toBe(15);
  expect(addXp(10, -50)).toBe(0);
});
