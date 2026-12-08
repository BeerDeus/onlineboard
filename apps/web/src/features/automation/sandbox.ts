/**
 * Scripts N3 : JavaScript execute dans QuickJS (WebAssembly), sans acces au DOM, au reseau ni a Firebase.
 * Le script lit un instantane du monde et emet des commandes ; l'hote (navigateur du MJ) les applique
 * ensuite dans l'ordre. Limites : temps, memoire, pile, nombre de commandes.
 */
import { type RollResult, roll } from '@onlineboard/engine';

export interface TokenView {
  id: string;
  name: string;
  x: number;
  y: number;
  hidden: boolean;
  conditions: string[];
  bar: { value: number; max: number } | null;
  player: boolean;
}

export interface ScriptWorld {
  event: string;
  token: TokenView | null;
  tokens: TokenView[];
  region: string | null;
  round: number;
  regions: Array<{ id: string; name: string; x: number; y: number }>;
  doors: Array<{ id: string; open: boolean; locked: boolean }>;
  args: Record<string, unknown>;
}

export type ScriptCommand =
  | { op: 'chat'; text: string; secret: boolean }
  | { op: 'roll'; label: string; secret: boolean; result: RollResult }
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'condition'; id: string; condition: string; on: boolean }
  | { op: 'damage'; id: string; amount: number }
  | { op: 'door'; wallId: string; state: 'open' | 'close' | 'lock' | 'unlock' }
  | { op: 'sound'; url: string; volume: number; name: string }
  | { op: 'playlist'; id: string; stop: boolean }
  | { op: 'journal'; id: string }
  | { op: 'scene'; id: string }
  | { op: 'notify'; text: string };

export interface ScriptResult {
  commands: ScriptCommand[];
  logs: string[];
  error: string | null;
  ms: number;
}

export const SCRIPT_LIMITS = { timeMs: 1000, memory: 16 * 1024 * 1024, stack: 512 * 1024, commands: 60 };

const PRELUDE = `
const ob = (() => {
  const w = JSON.parse(__world);
  const call = (op, args) => {
    const r = __host(op, JSON.stringify(args === undefined ? null : args));
    return r === undefined ? undefined : JSON.parse(r);
  };
  const idOf = (t) => (t && typeof t === 'object' ? t.id : t);
  const api = {
    event: w.event, token: w.token, tokens: w.tokens, region: w.region, round: w.round,
    regions: w.regions, doors: w.doors, args: w.args,
    chat: (text, opts) => call('chat', { text: String(text), secret: !!(opts && opts.secret) }),
    whisper: (text) => call('chat', { text: String(text), secret: true }),
    roll: (formula, label, opts) => call('roll', { formula: String(formula), label: label == null ? '' : String(label), secret: !!(opts && opts.secret) }),
    move: (t, x, y) => call('move', { id: idOf(t), x: Number(x), y: Number(y) }),
    moveToRegion: (t, name) => {
      const r = w.regions.find((x) => x.name.toLowerCase() === String(name).toLowerCase() || x.id === name);
      if (!r) throw new Error('Région introuvable : ' + name);
      return call('move', { id: idOf(t), x: r.x, y: r.y });
    },
    addCondition: (t, c) => call('condition', { id: idOf(t), condition: String(c), on: true }),
    removeCondition: (t, c) => call('condition', { id: idOf(t), condition: String(c), on: false }),
    damage: (t, n) => call('damage', { id: idOf(t), amount: Number(n) }),
    heal: (t, n) => call('damage', { id: idOf(t), amount: -Number(n) }),
    door: (id, state) => call('door', { wallId: String(id), state: String(state || 'open') }),
    sound: (url, volume, name) => call('sound', { url: String(url), volume: volume == null ? 1 : Number(volume), name: name == null ? '' : String(name) }),
    playlist: (id, stop) => call('playlist', { id: String(id), stop: !!stop }),
    showJournal: (id) => call('journal', { id: String(id) }),
    scene: (id) => call('scene', { id: String(id) }),
    notify: (text) => call('notify', { text: String(text) }),
    find: (name) => w.tokens.find((t) => t.name.toLowerCase().includes(String(name).toLowerCase())) || null,
    random: (n) => 1 + Math.floor(Math.random() * Math.max(1, Number(n) || 1)),
    log: (...a) => call('log', { text: a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') }),
  };
  return Object.freeze(api);
})();
const console = Object.freeze({ log: ob.log, warn: ob.log, error: ob.log });
`;

const STATES = ['open', 'close', 'lock', 'unlock'] as const;
const str = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const num = (v: unknown) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('Nombre attendu');
  return n;
};

/** Valide une commande emise par le script et calcule les jets cote hote. */
function command(
  op: string,
  a: Record<string, unknown>,
  logs: string[],
): { cmd?: ScriptCommand; ret?: unknown } {
  switch (op) {
    case 'log':
      logs.push(str(a.text, 500));
      return {};
    case 'chat':
      return { cmd: { op, text: str(a.text, 2000), secret: !!a.secret } };
    case 'roll': {
      const result = roll(str(a.formula, 200));
      return {
        cmd: { op, label: str(a.label, 120), secret: !!a.secret, result },
        ret: { total: result.total, text: result.breakdown, crit: result.crit },
      };
    }
    case 'move':
      return { cmd: { op, id: str(a.id, 40), x: num(a.x), y: num(a.y) } };
    case 'condition':
      return { cmd: { op, id: str(a.id, 40), condition: str(a.condition, 40), on: !!a.on } };
    case 'damage':
      return { cmd: { op, id: str(a.id, 40), amount: Math.round(num(a.amount)) } };
    case 'door': {
      const state = STATES.find((s) => s === a.state);
      if (!state) throw new Error('État de porte : open, close, lock ou unlock');
      return { cmd: { op, wallId: str(a.wallId, 40), state } };
    }
    case 'sound': {
      const url = str(a.url, 2048);
      if (!/^https?:\/\//.test(url)) throw new Error('Adresse de son invalide');
      return { cmd: { op, url, volume: Math.min(1, Math.max(0, num(a.volume))), name: str(a.name, 120) } };
    }
    case 'playlist':
      return { cmd: { op, id: str(a.id, 40), stop: !!a.stop } };
    case 'journal':
    case 'scene':
      return { cmd: { op, id: str(a.id, 40) } };
    case 'notify':
      return { cmd: { op, text: str(a.text, 300) } };
    default:
      throw new Error(`Fonction inconnue : ${op}`);
  }
}

type QuickJSModule = Awaited<ReturnType<typeof import('quickjs-emscripten')['getQuickJS']>>;
let loading: Promise<{
  QuickJS: QuickJSModule;
  deadline: typeof import('quickjs-emscripten')['shouldInterruptAfterDeadline'];
}> | null = null;

function load() {
  loading ??= import('quickjs-emscripten').then(async (m) => ({
    QuickJS: await m.getQuickJS(),
    deadline: m.shouldInterruptAfterDeadline,
  }));
  return loading;
}

/** Execute un script dans un bac a sable neuf. Ne leve jamais : l'erreur est dans `error`. */
export async function runScript(
  code: string,
  world: ScriptWorld,
  limits: Partial<typeof SCRIPT_LIMITS> = {},
): Promise<ScriptResult> {
  const L = { ...SCRIPT_LIMITS, ...limits };
  const t0 = performance.now();
  const commands: ScriptCommand[] = [];
  const logs: string[] = [];
  let error: string | null = null;
  const { QuickJS, deadline } = await load();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(L.memory);
  runtime.setMaxStackSize(L.stack);
  runtime.setInterruptHandler(deadline(Date.now() + L.timeMs));
  const vm = runtime.newContext();
  try {
    const host = vm.newFunction('__host', (opH, argsH) => {
      const op = vm.getString(opH);
      const raw = vm.getString(argsH);
      try {
        const args = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
        const { cmd, ret } = command(op, args, logs);
        if (cmd) {
          if (commands.length >= L.commands) throw new Error(`Trop d’actions (max ${L.commands})`);
          commands.push(cmd);
        }
        return ret === undefined ? vm.undefined : vm.newString(JSON.stringify(ret));
      } catch (e) {
        return { error: vm.newError(e instanceof Error ? e.message : String(e)) };
      }
    });
    vm.setProp(vm.global, '__host', host);
    host.dispose();
    const w = vm.newString(JSON.stringify(world));
    vm.setProp(vm.global, '__world', w);
    w.dispose();
    const src = `${PRELUDE}\n(function () {\n"use strict";\n${code}\n})();`;
    const res = vm.evalCode(src, 'script.js');
    if (res.error) {
      const e = vm.dump(res.error) as { name?: string; message?: string } | string;
      res.error.dispose();
      const msg = typeof e === 'string' ? e : `${e?.name ?? 'Erreur'} : ${e?.message ?? ''}`;
      error = /interrupted/i.test(msg) ? `Script interrompu : plus de ${L.timeMs} ms` : msg;
    } else {
      res.value.dispose();
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    if (/memory/i.test(error)) error = 'Mémoire du script dépassée';
  } finally {
    vm.dispose();
    runtime.dispose();
  }
  return { commands, logs, error, ms: Math.round(performance.now() - t0) };
}
