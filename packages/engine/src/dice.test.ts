import { describe, expect, it } from 'vitest';
import { DiceError, fixedRng, parse, roll, seededRng, validate } from './dice';

const r = (expr: string, faces: number[], sides: number, context?: Record<string, unknown>) =>
  roll(expr, { rng: fixedRng(faces, sides), context });

describe('parse / validate', () => {
  it.each([
    '1d20',
    'd20',
    '2d6+3',
    '4d6kh3',
    '4d6k3',
    '2d20kl1',
    '4d6dl1',
    '3d6!',
    '3d6!>=5',
    '2d10r1',
    '2d10rr<2',
    '10d10>=7',
    '10d10>=7f1',
    '1d20cs>=19',
    'd%',
    '4dF',
    '1d20 + @for.mod',
    '(@niveau)d6',
    'floor((@for - 10) / 2)',
    'max(1d6, 1d8)',
    '-1d4 + 2 * (3 - 1)',
  ])('accepte %s', (e) => {
    expect(validate(e)).toEqual({ ok: true });
  });

  it.each(['', '1d', '2d6+', '(1d6', '1d6)', 'x', '1d0', '3d6 4'])('refuse « %s »', (e) => {
    expect(validate(e).ok).toBe(false);
  });
});

describe('evaluate', () => {
  it('somme simple + modificateur', () => {
    const res = r('2d6+3', [4, 5], 6);
    expect(res.total).toBe(12);
    expect(res.groups[0]!.dice.map((d) => d.value)).toEqual([4, 5]);
    expect(res.breakdown).toBe('2d6 [4, 5] + 3 = 12');
  });

  it('priorite des operateurs et division entiere', () => {
    expect(roll('2 + 3 * 4').total).toBe(14);
    expect(roll('(2 + 3) * 4').total).toBe(20);
    expect(roll('7 / 2').total).toBe(3);
    expect(roll('-7 / 2').total).toBe(-4);
    expect(() => roll('1 / 0')).toThrow(DiceError);
  });

  it('keep highest / lowest', () => {
    expect(r('4d6kh3', [6, 1, 5, 3], 6).total).toBe(14);
    expect(r('2d20kl1', [17, 4], 20).total).toBe(4);
    expect(r('4d6dl1', [6, 1, 5, 3], 6).total).toBe(14);
    expect(r('4d6dh1', [6, 1, 5, 3], 6).total).toBe(9);
  });

  it('des explosifs', () => {
    const res = r('2d6!', [6, 6, 2, 3], 6);
    expect(res.groups[0]!.dice.map((d) => d.value)).toEqual([6, 6, 2, 3]);
    expect(res.total).toBe(17);
  });

  it('relance unique et recursive', () => {
    expect(r('1d10r1', [1, 1], 10).total).toBe(1);
    expect(r('1d10rr1', [1, 1, 7], 10).total).toBe(7);
    expect(() => roll('1d6r<7')).toThrow(/toutes les faces/);
  });

  it('pool de succes avec echecs', () => {
    const res = r('5d10>=7f1', [7, 10, 3, 1, 8], 10);
    expect(res.total).toBe(2);
    expect(res.groups[0]!.isPool).toBe(true);
  });

  it('references au contexte', () => {
    const ctx = { for: { mod: 3 }, niveau: 2 };
    expect(r('1d20 + @for.mod', [10], 20, ctx).total).toBe(13);
    expect(r('(@niveau)d6', [2, 3], 6, ctx).total).toBe(5);
    expect(() => roll('@inconnu + 1', { context: ctx })).toThrow(/Référence inconnue/);
  });

  it('seuils lus dans le contexte (systemes a pourcentage)', () => {
    const ctx = { discretion: { value: 45 } };
    expect(r('1d100<=@discretion', [30], 100, ctx).total).toBe(1);
    expect(r('1d100 <= @discretion', [80], 100, ctx).total).toBe(0);
    expect(r('3d6>=@seuil', [6, 2, 5], 6, { seuil: 5 }).total).toBe(2);
    expect(() => roll('1d100<=@absent')).toThrow(/Référence inconnue/);
  });

  it('fonctions', () => {
    expect(roll('floor((15 - 10) / 2)').total).toBe(2);
    expect(roll('min(3, 8, 1)').total).toBe(1);
    expect(roll('abs(-4)').total).toBe(4);
  });

  it('d% et Fudge', () => {
    expect(r('d%', [42], 100).total).toBe(42);
    const f = roll('4dF', { rng: seededRng(1) });
    expect(f.total).toBeGreaterThanOrEqual(-4);
    expect(f.total).toBeLessThanOrEqual(4);
  });

  it('critiques sur jet a un de garde', () => {
    expect(r('1d20+5', [20], 20).crit).toBe('success');
    expect(r('1d20+5', [1], 20).crit).toBe('failure');
    expect(r('1d20cs>=19', [19], 20).crit).toBe('success');
    expect(r('2d20kh1', [3, 20], 20).crit).toBe('success');
    expect(r('2d6', [6, 6], 6).crit).toBeNull();
  });

  it('limites de securite', () => {
    expect(() => roll('1000d6')).toThrow(/Maximum/);
    expect(() => parse('1d100000')).toThrow(/Maximum/);
  });

  it('distribution plausible (seeded)', () => {
    const rng = seededRng(42);
    let sum = 0;
    for (let i = 0; i < 2000; i++) sum += roll('1d20', { rng }).total;
    expect(sum / 2000).toBeGreaterThan(9.5);
    expect(sum / 2000).toBeLessThan(11.5);
  });
});
