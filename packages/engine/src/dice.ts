/**
 * Moteur de des — parseur + evaluateur d'expressions de jets.
 *
 * Syntaxe supportee :
 *   2d6+3           somme + arithmetique (+ - * / et parentheses, division entiere arrondie vers le bas)
 *   d20, d%         1d20 implicite, d% = d100
 *   4dF             des Fudge (-1/0/+1)
 *   4d6kh3 / 4d6k3  garder les plus hauts      2d20kl1  garder les plus bas
 *   4d6dl1 / dh1    ecarter les plus bas/hauts
 *   3d6!            explosifs (relance et ajoute sur le max), 3d6!>=5 seuil d'explosion
 *   2d10r1 / r<2    relancer (une fois par de) les valeurs correspondantes ; rr = relance recursive
 *   10d10>=7        pool : compte les succes (>, >=, <, <=, =) ; f<=1 compte des echecs a soustraire
 *   1d20cs>=19      plage de critique (cs) / d'echec critique (cf) pour l'affichage
 *   @for, @for.mod  references a des valeurs fournies par le contexte (fiche de personnage)
 *   floor() ceil() round() abs() min(a,b) max(a,b)
 *
 * Le hasard est injectable (tests deterministes, jets "de confiance" cote serveur).
 */

export type Rng = () => number;

export type CompareOp = '>' | '>=' | '<' | '<=' | '=';
export interface Compare {
  op: CompareOp;
  value: number;
  /** Seuil lu dans le contexte (ex. 1d100<=@discretion). */
  ref?: string;
}

export interface DiceModifiers {
  keep?: { which: 'high' | 'low'; count: number };
  drop?: { which: 'high' | 'low'; count: number };
  explode?: Compare | true;
  reroll?: { cmp: Compare; recursive: boolean };
  success?: Compare;
  failure?: Compare;
  critSuccess?: Compare;
  critFailure?: Compare;
}

export type Node =
  | { type: 'num'; value: number }
  | { type: 'ref'; path: string }
  | { type: 'dice'; count: Node; sides: number | 'F'; mods: DiceModifiers }
  | { type: 'bin'; op: '+' | '-' | '*' | '/'; left: Node; right: Node }
  | { type: 'neg'; expr: Node }
  | { type: 'call'; fn: string; args: Node[] };

export interface DieResult {
  value: number;
  /** Ecarte par keep/drop ou remplace par une relance. */
  discarded?: boolean;
  rerolled?: boolean;
  exploded?: boolean;
  success?: boolean;
  failure?: boolean;
  crit?: 'success' | 'failure';
}

export interface DiceGroupResult {
  notation: string;
  sides: number | 'F';
  dice: DieResult[];
  total: number;
  /** Vrai si le groupe compte des succes plutot qu'une somme. */
  isPool: boolean;
}

export interface RollResult {
  expression: string;
  total: number;
  groups: DiceGroupResult[];
  /** Texte detaille, ex. "4d6kh3 [6, 5, 3, ~~1~~] + 2 = 16" */
  breakdown: string;
  crit: 'success' | 'failure' | null;
}

export class DiceError extends Error {
  constructor(
    message: string,
    public readonly position?: number,
  ) {
    super(message);
    this.name = 'DiceError';
  }
}

export const DICE_LIMITS = { maxDice: 500, maxSides: 10000, maxExplosions: 100 } as const;
const FUNCTIONS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max']);

// ======================= Tokenizer + parser (descente recursive) =======================

class Parser {
  private i = 0;
  constructor(private readonly src: string) {}

  parse(): Node {
    const node = this.expr();
    this.ws();
    if (this.i < this.src.length) this.fail(`Caractère inattendu « ${this.src[this.i]} »`);
    return node;
  }

  private fail(msg: string): never {
    throw new DiceError(`${msg} (position ${this.i + 1})`, this.i);
  }
  private ws() {
    while (this.i < this.src.length && /\s/.test(this.src[this.i]!)) this.i++;
  }
  private peek(s: string): boolean {
    this.ws();
    return this.src.startsWith(s, this.i);
  }
  private eat(s: string): boolean {
    if (this.peek(s)) {
      this.i += s.length;
      return true;
    }
    return false;
  }
  private peekRaw(re: RegExp): RegExpMatchArray | null {
    return this.src.slice(this.i).match(re);
  }

  private expr(): Node {
    let left = this.term();
    for (;;) {
      if (this.eat('+')) left = { type: 'bin', op: '+', left, right: this.term() };
      else if (this.eat('-')) left = { type: 'bin', op: '-', left, right: this.term() };
      else return left;
    }
  }

  private term(): Node {
    let left = this.unary();
    for (;;) {
      if (this.eat('*')) left = { type: 'bin', op: '*', left, right: this.unary() };
      else if (this.eat('/')) left = { type: 'bin', op: '/', left, right: this.unary() };
      else return left;
    }
  }

  private unary(): Node {
    if (this.eat('-')) return { type: 'neg', expr: this.unary() };
    if (this.eat('+')) return this.unary();
    return this.postfixDice(this.atom());
  }

  /** `(expr)d6` ou `@nb d6` : nombre de des calcule. */
  private postfixDice(base: Node): Node {
    this.ws();
    if (this.peekRaw(/^d(\d|%|F)/i) && base.type !== 'dice') return this.dice(base);
    return base;
  }

  private atom(): Node {
    this.ws();
    if (this.eat('(')) {
      const e = this.expr();
      if (!this.eat(')')) this.fail('Parenthèse fermante manquante');
      return e;
    }
    const ref = this.peekRaw(/^@([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)/);
    if (ref) {
      this.i += ref[0].length;
      return { type: 'ref', path: ref[1]! };
    }
    const fn = this.peekRaw(/^([a-z]+)\s*\(/);
    if (fn && FUNCTIONS.has(fn[1]!)) {
      this.i += fn[0].length;
      const args: Node[] = [this.expr()];
      while (this.eat(',')) args.push(this.expr());
      if (!this.eat(')')) this.fail('Parenthèse fermante manquante');
      return { type: 'call', fn: fn[1]!, args };
    }
    const num = this.peekRaw(/^\d+(\.\d+)?/);
    if (num) {
      this.i += num[0].length;
      const value: Node = { type: 'num', value: Number(num[0]) };
      if (this.peekRaw(/^d(\d|%|F)/i)) return this.dice(value);
      return value;
    }
    if (this.peekRaw(/^d(\d|%|F)/i)) return this.dice({ type: 'num', value: 1 });
    if (this.i >= this.src.length) this.fail('Expression incomplète');
    this.fail(`Caractère inattendu « ${this.src[this.i]} »`);
  }

  private dice(count: Node): Node {
    this.i++; // 'd'
    let sides: number | 'F';
    if (this.src[this.i] === '%') {
      this.i++;
      sides = 100;
    } else if (this.src[this.i] === 'F' || this.src[this.i] === 'f') {
      this.i++;
      sides = 'F';
    } else {
      const m = this.peekRaw(/^\d+/);
      if (!m) this.fail('Nombre de faces attendu après « d »');
      this.i += m[0].length;
      sides = Number(m[0]);
      if (sides < 1) this.fail('Un dé doit avoir au moins 1 face');
      if (sides > DICE_LIMITS.maxSides) this.fail(`Maximum ${DICE_LIMITS.maxSides} faces`);
    }
    return { type: 'dice', count, sides, mods: this.modifiers() };
  }

  private compare(required: boolean): Compare | null {
    const m = this.peekRaw(/^(>=|<=|>|<|=)?\s*(\d+|@[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)/);
    if (!m || (!m[1] && m[2]!.startsWith('@'))) {
      if (required) this.fail('Comparaison attendue (ex. >=5)');
      return null;
    }
    this.i += m[0].length;
    const op = (m[1] as CompareOp | undefined) ?? '=';
    const target = m[2]!;
    return target.startsWith('@') ? { op, value: 0, ref: target.slice(1) } : { op, value: Number(target) };
  }

  private modifiers(): DiceModifiers {
    const mods: DiceModifiers = {};
    for (;;) {
      const rest = this.src.slice(this.i);
      const keep = rest.match(/^(kh|kl|k)(\d+)/);
      if (keep) {
        this.i += keep[0].length;
        mods.keep = { which: keep[1] === 'kl' ? 'low' : 'high', count: Number(keep[2]) };
        continue;
      }
      const drop = rest.match(/^(dh|dl)(\d+)/);
      if (drop) {
        this.i += drop[0].length;
        mods.drop = { which: drop[1] === 'dh' ? 'high' : 'low', count: Number(drop[2]) };
        continue;
      }
      if (rest.startsWith('!')) {
        this.i++;
        mods.explode = this.compare(false) ?? true;
        continue;
      }
      const reroll = rest.match(/^rr?/);
      if (reroll) {
        this.i += reroll[0].length;
        mods.reroll = { cmp: this.compare(true)!, recursive: reroll[0] === 'rr' };
        continue;
      }
      const crit = rest.match(/^c([sf])/);
      if (crit) {
        this.i += crit[0].length;
        const c = this.compare(true)!;
        if (crit[1] === 's') mods.critSuccess = c;
        else mods.critFailure = c;
        continue;
      }
      const fail = rest.match(/^f(?=[<>=\d])/);
      if (fail) {
        this.i += fail[0].length;
        mods.failure = this.compare(true)!;
        continue;
      }
      const cmp = rest.match(/^\s*(>=|<=|>|<|=)/);
      if (cmp) {
        this.i += cmp[0].length - cmp[1]!.length;
        mods.success = this.compare(true)!;
        continue;
      }
      return mods;
    }
  }
}

export function parse(expression: string): Node {
  if (!expression.trim()) throw new DiceError('Expression vide');
  return new Parser(expression).parse();
}

// ======================= Evaluation =======================

export type RollContext = Record<string, unknown>;

function resolveRef(ctx: RollContext, path: string): number {
  let cur: unknown = ctx;
  for (const key of path.split('.')) {
    if (cur && typeof cur === 'object' && key in (cur as object)) cur = (cur as Record<string, unknown>)[key];
    else throw new DiceError(`Référence inconnue : @${path}`);
  }
  // Valeur composee (ex. caracteristique { value, mod }) : @for -> value, @for.mod -> mod
  if (cur && typeof cur === 'object' && 'value' in (cur as object)) cur = (cur as { value: unknown }).value;
  if (typeof cur === 'number' && Number.isFinite(cur)) return cur;
  if (typeof cur === 'string' && cur.trim() !== '' && Number.isFinite(Number(cur))) return Number(cur);
  if (typeof cur === 'boolean') return cur ? 1 : 0;
  throw new DiceError(`@${path} n'est pas un nombre`);
}

const COMPARE_KEYS = ['explode', 'success', 'failure', 'critSuccess', 'critFailure'] as const;

/** Remplace les seuils references (@x) par leur valeur. */
function resolveCompares(mods: DiceModifiers, ctx: RollContext): DiceModifiers {
  const out: DiceModifiers = { ...mods };
  for (const k of COMPARE_KEYS) {
    const c = out[k];
    if (c && c !== true && c.ref) out[k] = { op: c.op, value: resolveRef(ctx, c.ref) };
  }
  if (out.reroll?.cmp.ref)
    out.reroll = {
      ...out.reroll,
      cmp: { op: out.reroll.cmp.op, value: resolveRef(ctx, out.reroll.cmp.ref) },
    };
  return out;
}

const test = (v: number, c: Compare) =>
  c.op === '>'
    ? v > c.value
    : c.op === '>='
      ? v >= c.value
      : c.op === '<'
        ? v < c.value
        : c.op === '<='
          ? v <= c.value
          : v === c.value;

function rollOne(sides: number | 'F', rng: Rng): number {
  const r = Math.floor(rng() * (sides === 'F' ? 3 : sides));
  return sides === 'F' ? r - 1 : r + 1;
}

function rollGroup(
  count: number,
  sides: number | 'F',
  mods: DiceModifiers,
  rng: Rng,
  notation: string,
): DiceGroupResult {
  if (!Number.isInteger(count) || count < 0)
    throw new DiceError('Le nombre de dés doit être un entier positif');
  if (count > DICE_LIMITS.maxDice) throw new DiceError(`Maximum ${DICE_LIMITS.maxDice} dés par jet`);
  const max = sides === 'F' ? 1 : sides;
  const min = sides === 'F' ? -1 : 1;

  if (mods.reroll) {
    // Interdit les relances qui couvrent toutes les faces (boucle infinie)
    let all = true;
    for (let v = min; v <= max; v++) if (!test(v, mods.reroll.cmp)) all = false;
    if (all) throw new DiceError('La relance couvre toutes les faces du dé');
  }
  const explodeCmp: Compare | null =
    mods.explode === true ? { op: '>=', value: max } : (mods.explode ?? null);
  if (explodeCmp && (sides === 'F' || test(min, explodeCmp))) {
    throw new DiceError('Explosion impossible sur ce dé');
  }

  const dice: DieResult[] = [];
  let explosions = 0;
  for (let n = 0; n < count; n++) {
    let value = rollOne(sides, rng);
    if (mods.reroll && test(value, mods.reroll.cmp)) {
      do {
        dice.push({ value, discarded: true, rerolled: true });
        value = rollOne(sides, rng);
      } while (mods.reroll.recursive && test(value, mods.reroll.cmp));
    }
    dice.push({ value });
    while (explodeCmp && test(value, explodeCmp) && explosions < DICE_LIMITS.maxExplosions) {
      explosions++;
      dice[dice.length - 1]!.exploded = true;
      value = rollOne(sides, rng);
      dice.push({ value });
    }
  }

  // keep / drop sur les des actifs
  const active = dice.filter((d) => !d.discarded);
  const sorted = [...active].sort((a, b) => a.value - b.value);
  const discard = (list: DieResult[]) => {
    for (const d of list) d.discarded = true;
  };
  if (mods.keep) {
    const k = Math.min(mods.keep.count, sorted.length);
    discard(mods.keep.which === 'high' ? sorted.slice(0, sorted.length - k) : sorted.slice(k));
  }
  if (mods.drop) {
    const k = Math.min(mods.drop.count, sorted.length);
    discard(mods.drop.which === 'low' ? sorted.slice(0, k) : sorted.slice(sorted.length - k));
  }

  const kept = dice.filter((d) => !d.discarded);
  const critS = mods.critSuccess ?? (sides === 'F' ? null : { op: '>=' as const, value: max });
  const critF = mods.critFailure ?? (sides === 'F' ? null : { op: '<=' as const, value: min });
  for (const d of kept) {
    if (critS && test(d.value, critS)) d.crit = 'success';
    else if (critF && test(d.value, critF)) d.crit = 'failure';
  }

  const isPool = !!(mods.success || mods.failure);
  let total: number;
  if (isPool) {
    total = 0;
    for (const d of kept) {
      if (mods.success && test(d.value, mods.success)) {
        d.success = true;
        total++;
      } else if (mods.failure && test(d.value, mods.failure)) {
        d.failure = true;
        total--;
      }
    }
  } else {
    total = kept.reduce((s, d) => s + d.value, 0);
  }
  return { notation, sides, dice, total, isPool };
}

const fmtCmp = (c: Compare) => `${c.op === '=' ? '' : c.op}${c.ref ? `@${c.ref}` : c.value}`;

export function formatNode(n: Node): string {
  switch (n.type) {
    case 'num':
      return String(n.value);
    case 'ref':
      return `@${n.path}`;
    case 'neg':
      return `-${formatNode(n.expr)}`;
    case 'call':
      return `${n.fn}(${n.args.map(formatNode).join(', ')})`;
    case 'bin': {
      const wrap = (c: Node) =>
        c.type === 'bin' && (n.op === '*' || n.op === '/') && (c.op === '+' || c.op === '-')
          ? `(${formatNode(c)})`
          : formatNode(c);
      return `${wrap(n.left)} ${n.op} ${wrap(n.right)}`;
    }
    case 'dice': {
      const count = n.count.type === 'num' ? String(n.count.value) : `(${formatNode(n.count)})`;
      const m = n.mods;
      let s = `${count}d${n.sides}`;
      if (m.reroll) s += `${m.reroll.recursive ? 'rr' : 'r'}${fmtCmp(m.reroll.cmp)}`;
      if (m.explode) s += m.explode === true ? '!' : `!${fmtCmp(m.explode)}`;
      if (m.keep) s += `k${m.keep.which === 'high' ? 'h' : 'l'}${m.keep.count}`;
      if (m.drop) s += `d${m.drop.which === 'high' ? 'h' : 'l'}${m.drop.count}`;
      if (m.success) s += `${m.success.op}${m.success.ref ? `@${m.success.ref}` : m.success.value}`;
      if (m.failure) s += `f${fmtCmp(m.failure)}`;
      if (m.critSuccess) s += `cs${fmtCmp(m.critSuccess)}`;
      if (m.critFailure) s += `cf${fmtCmp(m.critFailure)}`;
      return s;
    }
  }
}

function describeGroup(g: DiceGroupResult): string {
  const parts = g.dice.map((d) => {
    let s = String(d.value);
    if (d.exploded) s += '!';
    if (d.success) s += '*';
    return d.discarded ? `~~${s}~~` : s;
  });
  return `${g.notation} [${parts.join(', ')}]${g.isPool ? ` (${g.total} succès)` : ''}`;
}

export interface RollOptions {
  context?: RollContext;
  rng?: Rng;
}

export function evaluate(node: Node, opts: RollOptions = {}): RollResult {
  const rng = opts.rng ?? Math.random;
  const ctx = opts.context ?? {};
  const groups: DiceGroupResult[] = [];

  const ev = (n: Node): { v: number; text: string } => {
    switch (n.type) {
      case 'num':
        return { v: n.value, text: String(n.value) };
      case 'ref': {
        const v = resolveRef(ctx, n.path);
        return { v, text: String(v) };
      }
      case 'neg': {
        const r = ev(n.expr);
        return { v: -r.v, text: `-${r.text}` };
      }
      case 'call': {
        const args = n.args.map(ev);
        const vals = args.map((a) => a.v);
        const f = n.fn;
        const v =
          f === 'floor'
            ? Math.floor(vals[0]!)
            : f === 'ceil'
              ? Math.ceil(vals[0]!)
              : f === 'round'
                ? Math.round(vals[0]!)
                : f === 'abs'
                  ? Math.abs(vals[0]!)
                  : f === 'min'
                    ? Math.min(...vals)
                    : Math.max(...vals);
        return { v, text: `${f}(${args.map((a) => a.text).join(', ')})` };
      }
      case 'bin': {
        const l = ev(n.left);
        const r = ev(n.right);
        let v: number;
        if (n.op === '+') v = l.v + r.v;
        else if (n.op === '-') v = l.v - r.v;
        else if (n.op === '*') v = l.v * r.v;
        else {
          if (r.v === 0) throw new DiceError('Division par zéro');
          v = Math.floor(l.v / r.v);
        }
        return { v, text: `${l.text} ${n.op} ${r.text}` };
      }
      case 'dice': {
        const count = ev(n.count).v;
        const mods = resolveCompares(n.mods, ctx);
        const notation = formatNode({ ...n, count: { type: 'num', value: count }, mods });
        const g = rollGroup(count, n.sides, mods, rng, notation);
        groups.push(g);
        return { v: g.total, text: describeGroup(g) };
      }
    }
  };

  const { v, text } = ev(node);
  const critDice = groups.flatMap((g) => g.dice.filter((d) => !d.discarded && d.crit));
  // Critique global uniquement sur les jets "a un de garde" (d20, 2d20kh1, d100…)
  const single = groups.length === 1 && groups[0]!.dice.filter((d) => !d.discarded).length === 1;
  const crit = single && critDice[0]?.crit ? critDice[0].crit : null;
  return { expression: formatNode(node), total: v, groups, breakdown: `${text} = ${v}`, crit };
}

/** Liste des references (@chemin) d'une expression. */
export function collectRefs(node: Node): string[] {
  const out = new Set<string>();
  const walk = (n: Node): void => {
    switch (n.type) {
      case 'ref':
        out.add(n.path);
        break;
      case 'neg':
        walk(n.expr);
        break;
      case 'bin':
        walk(n.left);
        walk(n.right);
        break;
      case 'call':
        n.args.forEach(walk);
        break;
      case 'dice': {
        walk(n.count);
        for (const k of COMPARE_KEYS) {
          const c = n.mods[k];
          if (c && c !== true && c.ref) out.add(c.ref);
        }
        if (n.mods.reroll?.cmp.ref) out.add(n.mods.reroll.cmp.ref);
        break;
      }
    }
  };
  walk(node);
  return [...out];
}

/** Vrai si l'expression lance des des (interdit dans les formules de fiche). */
export function hasDice(node: Node): boolean {
  switch (node.type) {
    case 'dice':
      return true;
    case 'neg':
      return hasDice(node.expr);
    case 'bin':
      return hasDice(node.left) || hasDice(node.right);
    case 'call':
      return node.args.some(hasDice);
    default:
      return false;
  }
}

/** Parse + evalue en une fois. */
export function roll(expression: string, opts: RollOptions = {}): RollResult {
  const result = evaluate(parse(expression), opts);
  return { ...result, expression: expression.trim() };
}

/** Valide une expression sans lancer (utile pour les editeurs de fiches). */
export function validate(expression: string): { ok: true } | { ok: false; error: string } {
  try {
    parse(expression);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Generateur pseudo-aleatoire deterministe (mulberry32) pour tests / rejeux. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RNG qui renvoie une sequence de faces donnee (tests). */
export function fixedRng(faces: number[], sides: number): Rng {
  let i = 0;
  return () => {
    const f = faces[i++ % faces.length]!;
    return (f - 1 + 0.5) / sides;
  };
}
