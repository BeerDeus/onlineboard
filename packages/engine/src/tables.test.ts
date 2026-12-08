import { describe, expect, it } from 'vitest';
import { seededRng } from './dice';
import {
  type DeckState,
  discardCard,
  drawCards,
  drawTable,
  findTable,
  parseTableText,
  type RollTable,
  remainingCards,
  resetDeck,
  reshuffleDiscard,
  resolveInline,
  tableRanges,
  validateTable,
} from './tables';

const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length]!;
};
let n = 0;
const gen = () => `r${++n}`;

const loot: RollTable = {
  name: 'Butin',
  formula: null,
  rows: [
    { id: 'a', weight: 3, text: '[[1d4]] pièces' },
    { id: 'b', weight: 1, text: 'Une gemme' },
  ],
};
const encounters: RollTable = {
  name: 'Rencontres des marais',
  formula: '1d6',
  rows: [
    { id: 'x', weight: 2, text: 'Rien' },
    { id: 'y', weight: 3, text: 'Des gobelins avec [[table:butin]]' },
    { id: 'z', weight: 1, text: 'Un dragon' },
  ],
};

describe('tables aleatoires', () => {
  it('plages consecutives selon les poids', () => {
    expect(tableRanges(encounters).map((r) => [r.min, r.max])).toEqual([
      [1, 2],
      [3, 5],
      [6, 6],
    ]);
    expect(validateTable(encounters)).toEqual([]);
    expect(validateTable({ ...encounters, formula: '1d8' })[0]?.message).toMatch(/ne couvrent pas/);
    expect(validateTable({ ...encounters, formula: '1d' })[0]?.message).toMatch(/Formule invalide/);
  });

  it('tirage pondere', () => {
    expect(drawTable(loot, [], seq(0.74, 0)).row?.id).toBe('a');
    expect(drawTable(loot, [], seq(0.76)).row?.id).toBe('b');
    const counts = { a: 0, b: 0 };
    const rng = seededRng(7);
    for (let i = 0; i < 4000; i++) counts[drawTable(loot, [], rng).row!.id as 'a' | 'b']++;
    expect(counts.a / 4000).toBeGreaterThan(0.7);
    expect(counts.a / 4000).toBeLessThan(0.8);
  });

  it('mode formule, tirage imbrique et jets en ligne', () => {
    // 1d6 -> 0.5 => 4 (ligne y) ; butin -> 0.1 => a ; 1d4 -> 0.99 => 4
    const d = drawTable(encounters, [loot, encounters], seq(0.5, 0.1, 0.99));
    expect(d.total).toBe(4);
    expect(d.row?.id).toBe('y');
    expect(d.text).toBe('Des gobelins avec 4 pièces');
    expect(d.nested).toHaveLength(1);
    expect(d.nested[0]?.table).toBe('Butin');
  });

  it('tables introuvables et boucles bornees', () => {
    expect(resolveInline('[[table:Nulle part]]', [])).toMatch(/introuvable/);
    const loop: RollTable = {
      name: 'Boucle',
      formula: null,
      rows: [{ id: 'l', weight: 1, text: 'x [[table:Boucle]]' }],
    };
    expect(drawTable(loop, [loop]).text).toMatch(/trop imbriqués/);
    expect(findTable([encounters], 'RENCONTRES des MARAIS')).toBe(encounters);
  });

  it('import texte', () => {
    const rows = parseTableText(
      '01-15 Rien\n16–20: Un loup\n3 | Gobelins\nUn ours\n21 Le Passeur\n22: Rien\n\n',
      gen,
    );
    expect(rows.map((r) => [r.weight, r.text])).toEqual([
      [15, 'Rien'],
      [5, 'Un loup'],
      [3, 'Gobelins'],
      [1, 'Un ours'],
      [1, 'Le Passeur'],
      [1, 'Rien'],
    ]);
  });
});

describe('paquets de cartes', () => {
  const deck: DeckState = {
    cards: ['1', '2', '3', '4'].map((id) => ({ id, name: `C${id}`, text: '', imageUrl: null })),
    drawn: [],
    discard: [],
  };
  it('pioche sans remise, defausse, remelange', () => {
    const a = drawCards(deck, 3, seq(0));
    expect(a.cards.map((c) => c.id)).toEqual(['1', '2', '3']);
    expect(remainingCards(a.state).map((c) => c.id)).toEqual(['4']);
    const b = drawCards(a.state, 5);
    expect(b.cards).toHaveLength(1);
    expect(remainingCards(b.state)).toHaveLength(0);
    let s = discardCard(b.state, '2');
    s = discardCard(s, '2');
    s = discardCard(s, 'nope');
    expect(s.discard).toEqual(['2']);
    s = reshuffleDiscard(s);
    expect(remainingCards(s).map((c) => c.id)).toEqual(['2']);
    expect(resetDeck(s).drawn).toEqual([]);
  });
});
