import { describe, expect, it } from 'vitest';
import { runScript, type ScriptWorld } from './sandbox';

const world: ScriptWorld = {
  event: 'enter',
  token: {
    id: 't1',
    name: 'Ayla',
    x: 105,
    y: 105,
    hidden: false,
    conditions: [],
    bar: { value: 10, max: 12 },
    player: true,
  },
  tokens: [],
  region: 'Dalle',
  round: 0,
  regions: [{ id: 'r2', name: 'Fosse', x: 455, y: 105 }],
  doors: [{ id: 'w1', open: false, locked: true }],
  args: {},
};
world.tokens = [world.token!];

describe('sandbox QuickJS', () => {
  it('emet des commandes dans l’ordre', async () => {
    const r = await runScript(
      `const j = ob.roll('2d6+1', 'Fléchettes');
       ob.chat(ob.token.name + ' subit ' + j.total);
       ob.damage(ob.token, j.total);
       ob.moveToRegion(ob.token, 'fosse');
       ob.door('w1', 'unlock');
       console.log('ok', ob.region);`,
      world,
    );
    expect(r.error).toBeNull();
    expect(r.commands.map((c) => c.op)).toEqual(['roll', 'chat', 'damage', 'move', 'door']);
    const total = r.commands[0]!.op === 'roll' ? r.commands[0]!.result.total : 0;
    expect(total).toBeGreaterThanOrEqual(3);
    expect(r.commands[2]).toEqual({ op: 'damage', id: 't1', amount: total });
    expect(r.commands[3]).toEqual({ op: 'move', id: 't1', x: 455, y: 105 });
    expect(r.logs).toEqual(['ok Dalle']);
  });
  it('isole le script (pas de DOM, pas de fetch)', async () => {
    const r = await runScript(`ob.chat(typeof window + typeof fetch + typeof document)`, world);
    expect(r.commands[0]).toEqual({ op: 'chat', text: 'undefinedundefinedundefined', secret: false });
  });
  it('coupe les boucles infinies', async () => {
    const r = await runScript('while (true) {}', world, { timeMs: 150 });
    expect(r.error).toMatch(/interrompu/);
  });
  it('remonte les erreurs et valide les arguments', async () => {
    expect((await runScript('ob.door("w1", "explose")', world)).error).toMatch(/porte/);
    expect((await runScript('ob.sound("javascript:x")', world)).error).toMatch(/son/);
    expect((await runScript('nope()', world)).error).toMatch(/ReferenceError/);
  });
  it('limite le nombre de commandes', async () => {
    const r = await runScript('for (let i = 0; i < 100; i++) ob.chat(i)', world, { commands: 5 });
    expect(r.error).toMatch(/Trop/);
    expect(r.commands).toHaveLength(5);
  });
});
