import { describe, expect, it } from 'vitest';
import { fixedRng, roll } from './dice';
import {
  bindSelf,
  type CharacterData,
  computeSheet,
  type FieldDef,
  initialData,
  pointBuySpent,
  type RuleSystem,
  refillResources,
  rowContext,
  slugify,
  validateCharacter,
  validateSystem,
} from './system';
import { systemFromTemplate, type TemplateId } from './templates';

const base = { description: '', playerEditable: false, gmOnly: false };

describe('computeSheet', () => {
  const d20 = systemFromTemplate('d20');

  it('calcule modificateurs, formules et ressources dans le bon ordre', () => {
    const data: CharacterData = { ...initialData(d20), for: 16, dex: 14, con: 12, niveau: 5 };
    delete data.pv;
    const c = computeSheet(d20, data);
    expect(c.errors).toEqual({});
    expect(c.numbers['for.mod']).toBe(3);
    expect(c.numbers['dex.mod']).toBe(2);
    expect(c.numbers.maitrise).toBe(3);
    expect(c.numbers.ca).toBe(12);
    // 8 + 1 + 4 * (5 + 1)
    expect(c.numbers['pv.max']).toBe(33);
    expect(c.numbers.pv).toBe(33);
  });

  it('refillResources recalcule les maximums apres modification', () => {
    const data = initialData(d20);
    expect(data.pv).toBe(8);
    const refilled = refillResources(d20, { ...data, con: 14 });
    expect(refilled.pv).toBe(10);
  });

  it('le contexte sert directement aux jets', () => {
    const c = computeSheet(d20, { ...initialData(d20), for: 18 });
    const r = roll(bindSelf('1d20 + @self.mod', 'for'), { context: c.context, rng: fixedRng([10], 20) });
    expect(r.total).toBe(14);
    expect(roll('@for + @pv.max', { context: c.context }).total).toBeGreaterThan(18);
  });

  it('jets de ligne de tableau', () => {
    const c = computeSheet(d20, initialData(d20));
    const ctx = rowContext(c.context, { id: 'r1', nom: 'Athlétisme', bonus: 5 });
    expect(roll('1d20 + @row.bonus', { context: ctx, rng: fixedRng([7], 20) }).total).toBe(12);
  });

  it('detecte les boucles de calcul', () => {
    const fields: FieldDef[] = [
      { ...base, type: 'formula', id: 'a', label: 'A', formula: '@b + 1', roll: null },
      { ...base, type: 'formula', id: 'b', label: 'B', formula: '@a + 1', roll: null },
    ];
    const c = computeSheet({ fields }, {});
    expect(c.errors.a).toMatch(/Boucle/);
  });

  it('refuse les des dans les formules', () => {
    const fields: FieldDef[] = [
      { ...base, type: 'formula', id: 'x', label: 'X', formula: '1d6', roll: null },
    ];
    expect(computeSheet({ fields }, {}).errors.x).toMatch(/dés/);
  });
});

describe('validateSystem', () => {
  it.each(['blank', 'd20', 'd100', 'pool', 'narrative'] as TemplateId[])('le gabarit %s est valide', (id) => {
    expect(validateSystem(systemFromTemplate(id))).toEqual([]);
  });

  it('signale identifiants, references inconnues, cycles, mise en page', () => {
    const s: RuleSystem = systemFromTemplate('blank');
    s.fields.push(
      { ...base, type: 'formula', id: 'Bad', label: 'Mauvais', formula: '1', roll: null },
      { ...base, type: 'formula', id: 'f1', label: 'F1', formula: '@inconnu + 1', roll: null },
      { ...base, type: 'formula', id: 'f2', label: 'F2', formula: '@f3', roll: null },
      { ...base, type: 'formula', id: 'f3', label: 'F3', formula: '@f2', roll: null },
    );
    s.layout.tabs[0]!.sections[0]!.fieldIds.push('fantome');
    const msgs = validateSystem(s)
      .map((i) => i.message)
      .join('\n');
    expect(msgs).toMatch(/Bad/);
    expect(msgs).toMatch(/@inconnu/);
    expect(msgs).toMatch(/Boucle/);
    expect(msgs).toMatch(/fantome/);
  });
});

describe('validateCharacter & achat de points', () => {
  const d20 = systemFromTemplate('d20');
  const ab = d20.creation.abilities!;

  it('achat de points standard (27)', () => {
    const data = { ...initialData(d20), for: 15, dex: 14, con: 13, int: 12, sag: 10, cha: 8 };
    expect(pointBuySpent(ab, data, d20.fields)).toBe(9 + 7 + 5 + 4 + 2 + 0);
    expect(validateCharacter(d20, 'Ayla', data, { creation: { method: 'pointbuy' } })).toEqual([]);
  });

  it('refuse un budget depasse ou une valeur hors bareme', () => {
    const over = { ...initialData(d20), for: 15, dex: 15, con: 15, int: 15, sag: 8, cha: 8 };
    expect(validateCharacter(d20, 'Ayla', over, { creation: { method: 'pointbuy' } })[0]?.message).toMatch(
      /Budget/,
    );
    const out = { ...initialData(d20), for: 18 };
    expect(validateCharacter(d20, 'Ayla', out, { creation: { method: 'pointbuy' } })[0]?.message).toMatch(
      /entre 8 et 15/,
    );
    expect(validateCharacter(d20, 'Ayla', out, { creation: { method: 'roll' } })).toEqual([]);
  });

  it('nom obligatoire, bornes et options', () => {
    const issues = validateCharacter(d20, '', { ...initialData(d20), niveau: 40, classe: 'pirate' });
    const msgs = issues.map((i) => i.message).join('\n');
    expect(msgs).toMatch(/nom/);
    expect(msgs).toMatch(/maximum 20/);
    expect(msgs).toMatch(/choix invalide/);
  });
});

describe('slugify', () => {
  it('produit des identifiants uniques et valides', () => {
    expect(slugify('Dextérité')).toBe('dexterite');
    expect(slugify('Points de vie', ['points_de_vie'])).toBe('points_de_vie_2');
    expect(slugify('2 armes')).toBe('armes');
    expect(slugify('Max')).toBe('max_1');
  });
});
