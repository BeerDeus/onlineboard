import { describe, expect, it } from 'vitest';
import {
  crossedZero,
  fillTemplate,
  matchesWho,
  passesChance,
  rectPoints,
  regionCenter,
  regionEvents,
} from './triggers';

const trap = { id: 'r1', points: rectPoints({ x: 100, y: 0 }, { x: 200, y: 100 }) };

describe('regionEvents', () => {
  it('entree et sortie', () => {
    const prev = new Map([['t', { x: 50, y: 50 }]]);
    expect(regionEvents(prev, [{ id: 't', x: 150, y: 50 }], [trap])).toEqual([
      { type: 'enter', regionId: 'r1', tokenId: 't' },
    ]);
    const prev2 = new Map([['t', { x: 150, y: 50 }]]);
    expect(regionEvents(prev2, [{ id: 't', x: 250, y: 50 }], [trap])[0]?.type).toBe('leave');
  });
  it('traversee en un seul deplacement', () => {
    const prev = new Map([['t', { x: 50, y: 50 }]]);
    const ev = regionEvents(prev, [{ id: 't', x: 300, y: 50 }], [trap]);
    expect(ev.map((e) => e.type)).toEqual(['enter', 'leave']);
  });
  it('immobile, nouveau jeton ou deplacement interne : rien', () => {
    const prev = new Map([['t', { x: 150, y: 50 }]]);
    expect(regionEvents(prev, [{ id: 't', x: 160, y: 60 }], [trap])).toEqual([]);
    expect(regionEvents(new Map(), [{ id: 'n', x: 150, y: 50 }], [trap])).toEqual([]);
  });
});

describe('filtres', () => {
  const pc = { name: 'Ayla Brisevent', ownerIds: ['u1'] };
  const npc = { name: 'Goule', ownerIds: [] };
  it('qui', () => {
    expect(matchesWho({ who: 'pc', name: '' }, pc)).toBe(true);
    expect(matchesWho({ who: 'pc', name: '' }, npc)).toBe(false);
    expect(matchesWho({ who: 'npc', name: '' }, npc)).toBe(true);
    expect(matchesWho({ who: 'named', name: 'ayla' }, pc)).toBe(true);
    expect(matchesWho({ who: 'named', name: '' }, pc)).toBe(false);
    expect(matchesWho({ who: 'any', name: '' }, null)).toBe(true);
    expect(matchesWho({ who: 'pc', name: '' }, null)).toBe(false);
  });
  it('chance', () => {
    expect(passesChance(100, () => 0.999)).toBe(true);
    expect(passesChance(30, () => 0.2)).toBe(true);
    expect(passesChance(30, () => 0.5)).toBe(false);
    expect(passesChance(0, () => 0)).toBe(false);
  });
  it('jauge a zero', () => {
    expect(crossedZero(3, 0)).toBe(true);
    expect(crossedZero(0, -2)).toBe(false);
    expect(crossedZero(null, 0)).toBe(false);
  });
});

describe('utilitaires', () => {
  it('rectangle et centre', () => {
    expect(rectPoints({ x: 10, y: 20 }, { x: 0, y: 0 })).toEqual([0, 0, 10, 0, 10, 20, 0, 20]);
    expect(regionCenter(trap.points)).toEqual({ x: 150, y: 50 });
  });
  it('gabarit', () => {
    expect(fillTemplate('{jeton} marche sur {region} ({x})', { jeton: 'Ayla', region: 'la dalle' })).toBe(
      'Ayla marche sur la dalle ({x})',
    );
  });
});
