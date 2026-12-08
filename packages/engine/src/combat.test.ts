import { describe, expect, it } from 'vitest';
import {
  addCombatant,
  type Combatant,
  type CombatState,
  currentId,
  EMPTY_COMBAT,
  endCombat,
  initiativeExpression,
  nextTurn,
  normalizeCombat,
  prevTurn,
  removeCombatant,
  sortOrder,
  startCombat,
  updateCombatant,
} from './combat';

const c = (name: string, initiative: number | null, extra: Partial<Combatant> = {}): Combatant => ({
  name,
  tokenId: null,
  actorId: null,
  imageUrl: null,
  initiative,
  hidden: false,
  ownerIds: [],
  effects: [],
  defeated: false,
  ...extra,
});

function setup(): CombatState {
  let s: CombatState = { ...EMPTY_COMBAT };
  s = addCombatant(s, 'a', c('Ayla', 15));
  s = addCombatant(s, 'g', c('Gobelin', 18));
  s = addCombatant(s, 'b', c('Bran', null));
  s = addCombatant(s, 'o', c('Ogre', 4));
  return s;
}

describe('ordre', () => {
  it('initiative decroissante, sans initiative en dernier', () => {
    expect(setup().order).toEqual(['g', 'a', 'o', 'b']);
    expect(sortOrder({ x: c('X', 3), y: c('Y', 3) }, ['y', 'x'])).toEqual(['y', 'x']);
  });
  it('changer une initiative garde la main au meme combattant', () => {
    let s = startCombat(setup());
    s = nextTurn(s).state; // a
    expect(currentId(s)).toBe('a');
    s = updateCombatant(s, 'b', { initiative: 20 });
    expect(s.order).toEqual(['b', 'g', 'a', 'o']);
    expect(currentId(s)).toBe('a');
  });
  it('ajout / retrait pendant le combat', () => {
    let s = startCombat(setup());
    s = nextTurn(nextTurn(s).state).state; // o
    s = removeCombatant(s, 'g');
    expect(currentId(s)).toBe('o');
    s = removeCombatant(s, 'o');
    expect(currentId(s)).toBe('b');
    s = removeCombatant(s, 'b');
    expect(currentId(s)).toBe('a');
    expect(removeCombatant(s, 'zz')).toBe(s);
  });
});

describe('tours', () => {
  it('rounds, vaincus sautes', () => {
    let s = startCombat(setup());
    expect([s.round, currentId(s)]).toEqual([1, 'g']);
    s = updateCombatant(s, 'o', { defeated: true });
    s = nextTurn(s).state;
    s = nextTurn(s).state;
    expect(currentId(s)).toBe('b');
    s = nextTurn(s).state;
    expect([s.round, currentId(s)]).toEqual([2, 'g']);
    s = prevTurn(s);
    expect([s.round, currentId(s)]).toEqual([1, 'b']);
    s = prevTurn(prevTurn(s));
    expect(prevTurn(s)).toBe(s);
  });
  it('le combat commence au premier combattant debout', () => {
    const s = startCombat(updateCombatant(setup(), 'g', { defeated: true }));
    expect(currentId(s)).toBe('a');
  });
  it('effets decomptes en fin de tour du porteur', () => {
    let s = startCombat(setup());
    s = updateCombatant(s, 'g', {
      effects: [
        { id: 'e1', name: 'Étourdi', rounds: 1 },
        { id: 'e2', name: 'Béni', rounds: 3 },
        { id: 'e3', name: 'Rage', rounds: null },
      ],
    });
    const r = nextTurn(s);
    expect(r.expired).toEqual([{ combatantId: 'g', effect: { id: 'e1', name: 'Étourdi', rounds: 1 } }]);
    expect(r.state.combatants.g?.effects).toEqual([
      { id: 'e2', name: 'Béni', rounds: 2 },
      { id: 'e3', name: 'Rage', rounds: null },
    ]);
    // Les effets des autres ne bougent pas
    expect(nextTurn(r.state).state.combatants.g?.effects).toHaveLength(2);
  });
  it('inactif ou vide : rien ne bouge', () => {
    const s = setup();
    expect(nextTurn(s).state).toBe(s);
    expect(endCombat()).toEqual(EMPTY_COMBAT);
  });
  it('limite de combattants', () => {
    let s: CombatState = { ...EMPTY_COMBAT };
    for (let i = 0; i < 60; i++) s = addCombatant(s, `c${i}`, c(`C${i}`, i));
    expect(() => addCombatant(s, 'x', c('X', 1))).toThrow();
  });
});

describe('utilitaires', () => {
  it('expression d’initiative', () => {
    expect(initiativeExpression(null)).toBe('1d20');
    expect(initiativeExpression({ fields: [{ id: 'initiative' }] })).toBe('1d20 + @initiative');
    expect(initiativeExpression({ initiative: '2d6 + @agi', fields: [] })).toBe('2d6 + @agi');
  });
  it('normalisation', () => {
    const s = normalizeCombat({ combatants: { a: { name: 'A', initiative: 3 } }, order: ['zz'], turn: 7 });
    expect(s.order).toEqual(['a']);
    expect(s.turn).toBe(0);
    expect(s.combatants.a).toMatchObject({ hidden: false, effects: [], ownerIds: [] });
    expect(normalizeCombat(null)).toEqual(EMPTY_COMBAT);
  });
});
