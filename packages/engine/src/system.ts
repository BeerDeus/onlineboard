/**
 * Systeme de regles personnalisable : definition des champs d'une fiche, formules,
 * calcul des valeurs derivees, validation du systeme et des personnages.
 *
 * References dans les formules et jets :
 *   @for          valeur du champ "for"
 *   @for.mod      modificateur calcule du champ "for"
 *   @pv / @pv.max valeur courante / maximum d'une ressource
 *   @self         (jets d'un champ) le champ lui-meme ; @self.mod son modificateur
 *   @row.col      (jets d'une liste) colonne de la ligne lancee
 */
import { collectRefs, DiceError, evaluate, hasDice, type Node, parse } from './dice';

// ======================= Types =======================

export const FIELD_TYPES = [
  'number',
  'text',
  'longtext',
  'boolean',
  'select',
  'resource',
  'formula',
  'list',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  number: 'Nombre',
  text: 'Texte court',
  longtext: 'Texte long',
  boolean: 'Case à cocher',
  select: 'Liste de choix',
  resource: 'Ressource (valeur / max)',
  formula: 'Formule calculée',
  list: 'Tableau (compétences, inventaire…)',
};

interface FieldBase {
  id: string;
  label: string;
  description: string;
  /** Le joueur peut modifier ce champ en jeu (sinon : MJ, ou pendant la creation). */
  playerEditable: boolean;
  /** Visible du MJ seulement. */
  gmOnly: boolean;
}

export interface NumberField extends FieldBase {
  type: 'number';
  default: number;
  min: number | null;
  max: number | null;
  /** Formule du modificateur (expose @id.mod), ex. floor((@for - 10) / 2). */
  modifier: string | null;
  /** Jet associe, ex. 1d20 + @self.mod */
  roll: string | null;
}
export interface TextField extends FieldBase {
  type: 'text' | 'longtext';
  default: string;
}
export interface BooleanField extends FieldBase {
  type: 'boolean';
  default: boolean;
}
export interface SelectOption {
  value: string;
  label: string;
}
export interface SelectField extends FieldBase {
  type: 'select';
  options: SelectOption[];
  default: string;
}
export interface ResourceField extends FieldBase {
  type: 'resource';
  /** Formule ou nombre du maximum. */
  max: string;
}
export interface FormulaField extends FieldBase {
  type: 'formula';
  formula: string;
  roll: string | null;
}
export interface ListColumn {
  id: string;
  label: string;
  type: 'text' | 'number' | 'boolean';
}
export interface ListField extends FieldBase {
  type: 'list';
  columns: ListColumn[];
  /** Jet d'une ligne, ex. 1d20 + @row.bonus */
  roll: string | null;
}

export type FieldDef =
  | NumberField
  | TextField
  | BooleanField
  | SelectField
  | ResourceField
  | FormulaField
  | ListField;

export interface SheetSection {
  id: string;
  title: string;
  columns: 1 | 2 | 3 | 4;
  fieldIds: string[];
}
export interface SheetTab {
  id: string;
  title: string;
  sections: SheetSection[];
}
export interface SheetLayout {
  tabs: SheetTab[];
}

export interface CreationStep {
  id: string;
  title: string;
  description: string;
  fieldIds: string[];
}

export type AbilityMethod = 'pointbuy' | 'roll' | 'manual';

export interface AbilityRules {
  /** Champs concernes (caracteristiques). */
  fieldIds: string[];
  methods: AbilityMethod[];
  pointBuy: { budget: number; min: number; max: number; costs: Record<string, number> | null };
  /** Expression tiree pour chaque caracteristique, ex. 4d6kh3 */
  rollExpression: string;
}

export interface CreationRules {
  /** Les joueurs peuvent creer leur personnage. */
  enabled: boolean;
  steps: CreationStep[];
  abilities: AbilityRules | null;
}

export interface NamedRoll {
  id: string;
  label: string;
  expression: string;
}

export interface RuleSystem {
  version: 1;
  fields: FieldDef[];
  layout: SheetLayout;
  creation: CreationRules;
  rolls: NamedRoll[];
  /** Ressource affichee en jauge sur les jetons lies. */
  tokenBar: string | null;
  /** Jet d'initiative du combat (ex. 1d20 + @dex.mod) ; absent = deduit des champs. */
  initiative?: string | null;
}

export interface ListRow {
  id: string;
  [column: string]: string | number | boolean;
}
export type FieldValue = number | string | boolean | ListRow[];
export type CharacterData = Record<string, FieldValue>;

export interface Issue {
  /** Champ / element concerne (pour l'affichage), ou '' pour le systeme global. */
  path: string;
  message: string;
}

// ======================= Utilitaires =======================

export const ID_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
const RESERVED = new Set(['self', 'row', 'value', 'mod', 'max', 'name', 'count']);

/** Identifiant de reference propose a partir d'un libelle : "Force" -> "force". */
export function slugify(label: string, taken: Iterable<string> = []): string {
  const base =
    label
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^[0-9_]+/, '')
      .slice(0, 28) || 'champ';
  const used = new Set(taken);
  let id = RESERVED.has(base) ? `${base}_1` : base;
  let i = 2;
  while (used.has(id)) id = `${base}_${i++}`;
  return id;
}

/** Remplace @self par la reference du champ. */
export function bindSelf(expression: string, fieldId: string): string {
  return expression.replace(/@self\b/g, `@${fieldId}`);
}

function safeParse(expr: string): { node: Node | null; error: string | null } {
  try {
    return { node: parse(expr), error: null };
  } catch (e) {
    return { node: null, error: e instanceof Error ? e.message : String(e) };
  }
}

export function emptyRow(field: ListField, id: string): ListRow {
  const row: ListRow = { id };
  for (const c of field.columns) row[c.id] = c.type === 'number' ? 0 : c.type === 'boolean' ? false : '';
  return row;
}

// ======================= Calcul de fiche =======================

interface FormulaNode {
  path: string;
  expr: string;
  /** Champ d'origine (pour les messages). */
  fieldId: string;
}

export interface ComputedSheet {
  /** Contexte pret pour les jets : { for: { value, mod }, pv: { value, max }, ... } */
  context: Record<string, unknown>;
  /** Valeurs numeriques par chemin : "for", "for.mod", "pv.max"… */
  numbers: Record<string, number>;
  /** Erreurs de calcul par chemin. */
  errors: Record<string, string>;
}

function numberOf(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return fallback;
}

/** Formules du systeme, indexees par chemin. */
function formulaNodes(fields: FieldDef[]): FormulaNode[] {
  const out: FormulaNode[] = [];
  for (const f of fields) {
    if (f.type === 'number' && f.modifier) out.push({ path: `${f.id}.mod`, expr: f.modifier, fieldId: f.id });
    if (f.type === 'resource') out.push({ path: `${f.id}.max`, expr: f.max, fieldId: f.id });
    if (f.type === 'formula') out.push({ path: f.id, expr: f.formula, fieldId: f.id });
  }
  return out;
}

/** Chemins de reference valides (entrees + formules). */
export function referencePaths(fields: FieldDef[]): Set<string> {
  const paths = new Set<string>();
  for (const f of fields) {
    switch (f.type) {
      case 'number':
        paths.add(f.id);
        if (f.modifier) paths.add(`${f.id}.mod`);
        break;
      case 'resource':
        paths.add(f.id);
        paths.add(`${f.id}.max`);
        break;
      case 'formula':
      case 'boolean':
      case 'select':
        paths.add(f.id);
        break;
      case 'list':
        paths.add(`${f.id}.count`);
        break;
      default:
        break;
    }
  }
  return paths;
}

/**
 * Ordonne les formules selon leurs dependances. Leve une erreur lisible en cas de cycle.
 */
function orderFormulas(
  nodes: FormulaNode[],
  parsed: Map<string, Node>,
): { order: FormulaNode[]; cycles: string[] } {
  const byPath = new Map(nodes.map((n) => [n.path, n]));
  const state = new Map<string, 0 | 1 | 2>();
  const order: FormulaNode[] = [];
  const cycles: string[] = [];
  const visit = (n: FormulaNode, stack: string[]) => {
    const s = state.get(n.path);
    if (s === 2) return;
    if (s === 1) {
      const loop = [...stack.slice(stack.indexOf(n.path)), n.path];
      cycles.push(loop.map((p) => `@${p}`).join(' → '));
      return;
    }
    state.set(n.path, 1);
    const node = parsed.get(n.path);
    for (const ref of node ? collectRefs(node) : []) {
      const dep = byPath.get(ref);
      if (dep) visit(dep, [...stack, n.path]);
    }
    state.set(n.path, 2);
    order.push(n);
  };
  for (const n of nodes) visit(n, []);
  return { order, cycles };
}

/** Calcule toutes les valeurs derivees d'un personnage. */
export function computeSheet(system: Pick<RuleSystem, 'fields'>, data: CharacterData): ComputedSheet {
  const context: Record<string, unknown> = {};
  const numbers: Record<string, number> = {};
  const errors: Record<string, string> = {};

  // 1) Entrees
  for (const f of system.fields) {
    const raw = data[f.id];
    switch (f.type) {
      case 'number': {
        const v = numberOf(raw, f.default);
        context[f.id] = { value: v };
        numbers[f.id] = v;
        break;
      }
      case 'boolean': {
        const v = typeof raw === 'boolean' ? raw : f.default;
        context[f.id] = v ? 1 : 0;
        numbers[f.id] = v ? 1 : 0;
        break;
      }
      case 'select': {
        // Une option numerique est utilisable dans les formules
        const v = typeof raw === 'string' ? raw : f.default;
        if (Number.isFinite(Number(v)) && v !== '') {
          context[f.id] = Number(v);
          numbers[f.id] = Number(v);
        }
        break;
      }
      case 'list': {
        const rows = Array.isArray(raw) ? raw : [];
        context[f.id] = { count: rows.length };
        numbers[`${f.id}.count`] = rows.length;
        break;
      }
      case 'resource':
        context[f.id] = { value: 0, max: 0 };
        break;
      default:
        break;
    }
  }

  // 2) Formules, dans l'ordre des dependances
  const nodes = formulaNodes(system.fields);
  const parsed = new Map<string, Node>();
  for (const n of nodes) {
    const { node, error } = safeParse(n.expr);
    if (node) parsed.set(n.path, node);
    else errors[n.path] = error ?? 'Formule invalide';
  }
  const { order, cycles } = orderFormulas(nodes, parsed);
  if (cycles.length) {
    for (const n of nodes) {
      const node = parsed.get(n.path);
      if (node && cycles.some((c) => c.includes(`@${n.path}`)))
        errors[n.path] = `Boucle de calcul : ${cycles[0]}`;
    }
  }
  for (const n of order) {
    const node = parsed.get(n.path);
    if (!node || errors[n.path]) continue;
    if (hasDice(node)) {
      errors[n.path] = 'Une formule de fiche ne peut pas lancer de dés.';
      continue;
    }
    try {
      const v = evaluate(node, { context }).total;
      numbers[n.path] = v;
      const [id, part] = n.path.split('.') as [string, string | undefined];
      if (part) {
        const target = (context[id] ?? {}) as Record<string, unknown>;
        target[part] = v;
        context[id] = target;
      } else {
        context[id] = { value: v };
      }
    } catch (e) {
      errors[n.path] = e instanceof Error ? e.message : String(e);
    }
  }

  // 3) Ressources : valeur courante (par defaut = maximum), bornee a [.., max]
  for (const f of system.fields) {
    if (f.type !== 'resource') continue;
    const max = numbers[`${f.id}.max`] ?? 0;
    const raw = data[f.id];
    const v = raw === undefined || raw === '' ? max : numberOf(raw, max);
    context[f.id] = { value: v, max };
    numbers[f.id] = v;
  }

  return { context, numbers, errors };
}

/** Contexte d'un jet de ligne de tableau (@row.col). */
export function rowContext(base: Record<string, unknown>, row: ListRow): Record<string, unknown> {
  const r: Record<string, number> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'id') continue;
    r[k] = numberOf(v, 0);
  }
  return { ...base, row: r };
}

// ======================= Achat de points =======================

/** Barème classique type d20 (8 -> 0 ... 15 -> 9). */
export const D20_POINT_BUY: Record<string, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

export function pointCost(rules: AbilityRules['pointBuy'], value: number): number | null {
  if (value < rules.min || value > rules.max) return null;
  if (rules.costs) {
    const c = rules.costs[String(value)];
    return c === undefined ? null : c;
  }
  return value - rules.min;
}

export function pointBuySpent(rules: AbilityRules, data: CharacterData, fields: FieldDef[]): number | null {
  let total = 0;
  for (const id of rules.fieldIds) {
    const f = fields.find((x) => x.id === id);
    const v = numberOf(data[id], f?.type === 'number' ? f.default : rules.pointBuy.min);
    const c = pointCost(rules.pointBuy, v);
    if (c === null) return null;
    total += c;
  }
  return total;
}

// ======================= Validation =======================

/** Verifie la coherence d'un systeme de regles (a afficher dans l'editeur). */
export function validateSystem(system: RuleSystem): Issue[] {
  const issues: Issue[] = [];
  const ids = new Set<string>();
  for (const f of system.fields) {
    if (!ID_PATTERN.test(f.id))
      issues.push({ path: f.id, message: `Identifiant « ${f.id} » invalide (minuscules, chiffres, _).` });
    else if (RESERVED.has(f.id)) issues.push({ path: f.id, message: `« ${f.id} » est un mot réservé.` });
    if (ids.has(f.id)) issues.push({ path: f.id, message: `Identifiant « ${f.id} » utilisé deux fois.` });
    ids.add(f.id);
    if (!f.label.trim()) issues.push({ path: f.id, message: 'Libellé manquant.' });
    if (f.type === 'select') {
      if (!f.options.length) issues.push({ path: f.id, message: `« ${f.label} » n’a aucune option.` });
      else if (!f.options.some((o) => o.value === f.default))
        issues.push({ path: f.id, message: `Valeur par défaut de « ${f.label} » absente des options.` });
    }
    if (f.type === 'number' && f.min !== null && f.max !== null && f.min > f.max) {
      issues.push({ path: f.id, message: `« ${f.label} » : minimum supérieur au maximum.` });
    }
    if (f.type === 'list') {
      const cols = new Set<string>();
      for (const c of f.columns) {
        if (!ID_PATTERN.test(c.id))
          issues.push({ path: f.id, message: `Colonne « ${c.label} » : identifiant invalide.` });
        if (cols.has(c.id)) issues.push({ path: f.id, message: `Colonne « ${c.id} » en double.` });
        cols.add(c.id);
      }
      if (!f.columns.length)
        issues.push({ path: f.id, message: `Le tableau « ${f.label} » n’a aucune colonne.` });
    }
  }

  // Formules : syntaxe, des interdits, references, cycles
  const paths = referencePaths(system.fields);
  const nodes = formulaNodes(system.fields);
  const parsed = new Map<string, Node>();
  for (const n of nodes) {
    const { node, error } = safeParse(n.expr);
    if (!node) {
      issues.push({ path: n.fieldId, message: `Formule de « ${n.fieldId} » : ${error}` });
      continue;
    }
    parsed.set(n.path, node);
    if (hasDice(node))
      issues.push({ path: n.fieldId, message: `La formule de « ${n.fieldId} » ne doit pas lancer de dés.` });
    for (const ref of collectRefs(node)) {
      if (!paths.has(ref))
        issues.push({
          path: n.fieldId,
          message: `Formule de « ${n.fieldId} » : référence inconnue @${ref}.`,
        });
    }
  }
  for (const c of orderFormulas(nodes, parsed).cycles)
    issues.push({ path: '', message: `Boucle de calcul : ${c}` });

  // Jets
  const checkRoll = (expr: string, where: string, extra: (ref: string) => boolean = () => false) => {
    const { node, error } = safeParse(expr);
    if (!node) {
      issues.push({ path: where, message: `Jet « ${where} » : ${error}` });
      return;
    }
    for (const ref of collectRefs(node)) {
      if (!paths.has(ref) && !extra(ref))
        issues.push({ path: where, message: `Jet « ${where} » : référence inconnue @${ref}.` });
    }
  };
  for (const f of system.fields) {
    if ((f.type === 'number' || f.type === 'formula') && f.roll) checkRoll(bindSelf(f.roll, f.id), f.id);
    if (f.type === 'list' && f.roll) {
      const cols = new Set(f.columns.filter((c) => c.type !== 'text').map((c) => `row.${c.id}`));
      checkRoll(f.roll, f.id, (ref) => cols.has(ref));
    }
  }
  for (const r of system.rolls) {
    if (!r.label.trim()) issues.push({ path: r.id, message: 'Jet sans nom.' });
    checkRoll(r.expression, r.label || r.id);
  }

  // Mise en page & creation
  for (const tab of system.layout.tabs) {
    for (const s of tab.sections) {
      for (const id of s.fieldIds) {
        if (!ids.has(id))
          issues.push({ path: id, message: `La fiche affiche « ${id} », qui n’existe plus.` });
      }
    }
  }
  for (const step of system.creation.steps) {
    for (const id of step.fieldIds) {
      if (!ids.has(id))
        issues.push({ path: id, message: `L’étape « ${step.title} » utilise « ${id} », qui n’existe plus.` });
    }
  }
  const ab = system.creation.abilities;
  if (ab) {
    for (const id of ab.fieldIds) {
      const f = system.fields.find((x) => x.id === id);
      if (!f || f.type !== 'number')
        issues.push({ path: id, message: `Caractéristique « ${id} » : doit être un champ Nombre.` });
    }
    if (!ab.methods.length)
      issues.push({ path: '', message: 'Choisis au moins une méthode de répartition des caractéristiques.' });
    if (ab.methods.includes('roll')) {
      const { error } = safeParse(ab.rollExpression);
      if (error) issues.push({ path: '', message: `Tirage des caractéristiques : ${error}` });
    }
    if (ab.pointBuy.min > ab.pointBuy.max)
      issues.push({ path: '', message: 'Achat de points : minimum supérieur au maximum.' });
  }
  if (system.tokenBar) {
    const f = system.fields.find((x) => x.id === system.tokenBar);
    if (!f || f.type !== 'resource')
      issues.push({ path: '', message: 'La jauge des jetons doit être une Ressource.' });
  }
  return issues;
}

export interface CharacterCheckOptions {
  /** Pendant la creation : verifie aussi l'achat de points. */
  creation?: { method: AbilityMethod } | null;
}

/** Verifie un personnage par rapport au systeme. */
export function validateCharacter(
  system: RuleSystem,
  name: string,
  data: CharacterData,
  opts: CharacterCheckOptions = {},
): Issue[] {
  const issues: Issue[] = [];
  if (!name.trim()) issues.push({ path: 'name', message: 'Ton personnage a besoin d’un nom.' });
  for (const f of system.fields) {
    const v = data[f.id];
    if (f.type === 'number' && v !== undefined) {
      const n = numberOf(v, Number.NaN);
      if (Number.isNaN(n)) issues.push({ path: f.id, message: `« ${f.label} » doit être un nombre.` });
      else {
        if (f.min !== null && n < f.min)
          issues.push({ path: f.id, message: `« ${f.label} » : minimum ${f.min}.` });
        if (f.max !== null && n > f.max)
          issues.push({ path: f.id, message: `« ${f.label} » : maximum ${f.max}.` });
      }
    }
    if (f.type === 'select' && v !== undefined && !f.options.some((o) => o.value === v)) {
      issues.push({ path: f.id, message: `« ${f.label} » : choix invalide.` });
    }
  }
  const ab = system.creation.abilities;
  if (opts.creation && ab) {
    const { method } = opts.creation;
    if (!ab.methods.includes(method))
      issues.push({ path: '', message: 'Méthode de répartition non autorisée.' });
    if (method === 'pointbuy') {
      const spent = pointBuySpent(ab, data, system.fields);
      if (spent === null) {
        issues.push({
          path: '',
          message: `Chaque caractéristique doit être entre ${ab.pointBuy.min} et ${ab.pointBuy.max}.`,
        });
      } else if (spent > ab.pointBuy.budget) {
        issues.push({ path: '', message: `Budget dépassé : ${spent} / ${ab.pointBuy.budget} points.` });
      }
    }
  }
  const computed = computeSheet(system, data);
  for (const [path, message] of Object.entries(computed.errors)) issues.push({ path, message });
  return issues;
}

/** Remet chaque ressource a son maximum (fin de creation, repos long...). */
export function refillResources(system: Pick<RuleSystem, 'fields'>, data: CharacterData): CharacterData {
  const next = { ...data };
  for (const f of system.fields) if (f.type === 'resource') delete next[f.id];
  const computed = computeSheet(system, next);
  for (const f of system.fields) if (f.type === 'resource') next[f.id] = computed.numbers[`${f.id}.max`] ?? 0;
  return next;
}

/** Donnees initiales d'un personnage (valeurs par defaut ; ressources pleines). */
export function initialData(system: RuleSystem): CharacterData {
  const data: CharacterData = {};
  for (const f of system.fields) {
    if (
      f.type === 'number' ||
      f.type === 'text' ||
      f.type === 'longtext' ||
      f.type === 'boolean' ||
      f.type === 'select'
    ) {
      data[f.id] = f.default;
    }
    if (f.type === 'list') data[f.id] = [];
  }
  const computed = computeSheet(system, data);
  for (const f of system.fields) if (f.type === 'resource') data[f.id] = computed.numbers[`${f.id}.max`] ?? 0;
  return data;
}

export { DiceError };
