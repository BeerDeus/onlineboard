/**
 * Tables aleatoires : tirage pondere, ou par jet (formule) avec des plages consecutives.
 *
 * Une ligne a un poids (entier >= 1). Sans formule, la probabilite d'une ligne est poids / total.
 * Avec une formule (ex. 1d100), les lignes couvrent des plages consecutives de largeur = poids,
 * a partir de `start` (1 par defaut) : 1d6 avec poids 2,3,1 => 1-2, 3-5, 6.
 *
 * Le texte d'un resultat peut contenir :
 *  - [[table:Nom]] : tirage imbrique dans une autre table (profondeur limitee) ;
 *  - [[2d6]] : jet de des remplace par son total.
 */
import { DiceError, type Rng, roll } from './dice';

export interface TableRow {
  id: string;
  weight: number;
  text: string;
}

export interface RollTable {
  name: string;
  /** Formule de tirage (1d100…) ; null = tirage pondere. */
  formula: string | null;
  /** Premiere valeur couverte quand une formule est utilisee. */
  start?: number;
  rows: TableRow[];
}

export const TABLE_LIMITS = { rows: 500, text: 1000, depth: 5 } as const;

export interface TableRange {
  row: TableRow;
  min: number;
  max: number;
}

/** Plages couvertes par chaque ligne (mode formule). */
export function tableRanges(t: Pick<RollTable, 'rows' | 'start'>): TableRange[] {
  let at = t.start ?? 1;
  return t.rows.map((row) => {
    const w = Math.max(1, Math.floor(row.weight || 1));
    const r = { row, min: at, max: at + w - 1 };
    at += w;
    return r;
  });
}

export function formatRange(r: { min: number; max: number }): string {
  return r.min === r.max ? String(r.min) : `${r.min}–${r.max}`;
}

export interface TableIssue {
  message: string;
}

export function validateTable(t: RollTable): TableIssue[] {
  const out: TableIssue[] = [];
  if (!t.name.trim()) out.push({ message: 'La table doit avoir un nom.' });
  if (t.rows.length === 0) out.push({ message: 'Ajoute au moins une ligne.' });
  if (t.rows.length > TABLE_LIMITS.rows) out.push({ message: `${TABLE_LIMITS.rows} lignes au plus.` });
  if (t.formula) {
    try {
      const r = roll(t.formula, { rng: () => 0 });
      const hi = roll(t.formula, { rng: () => 0.999999 });
      const ranges = tableRanges(t);
      const last = ranges[ranges.length - 1];
      const first = ranges[0];
      if (first && last && (first.min > r.total || last.max < hi.total)) {
        out.push({
          message: `Les plages (${first.min}–${last.max}) ne couvrent pas tous les résultats de ${t.formula} (${r.total}–${hi.total}).`,
        });
      }
    } catch (e) {
      out.push({ message: `Formule invalide : ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  return out;
}

export interface TableDraw {
  table: string;
  /** Total du jet (mode formule) ou null (pondere). */
  total: number | null;
  row: TableRow | null;
  /** Texte final, tirages imbriques et jets resolus. */
  text: string;
  /** Tirages imbriques effectues, dans l'ordre. */
  nested: TableDraw[];
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Retrouve une table par nom (insensible a la casse et aux accents). */
export function findTable<T extends { name: string }>(tables: readonly T[], name: string): T | null {
  const q = norm(name);
  return tables.find((t) => norm(t.name) === q) ?? null;
}

function pickRow(t: RollTable, rng: Rng): { row: TableRow | null; total: number | null } {
  if (t.rows.length === 0) return { row: null, total: null };
  if (t.formula) {
    const total = roll(t.formula, { rng }).total;
    const r = tableRanges(t).find((x) => total >= x.min && total <= x.max);
    return { row: r?.row ?? null, total };
  }
  const sum = t.rows.reduce((a, r) => a + Math.max(1, Math.floor(r.weight || 1)), 0);
  let k = rng() * sum;
  for (const row of t.rows) {
    k -= Math.max(1, Math.floor(row.weight || 1));
    if (k < 0) return { row, total: null };
  }
  return { row: t.rows[t.rows.length - 1] ?? null, total: null };
}

/** Remplace [[table:Nom]] et [[expr]] dans un texte. */
export function resolveInline(
  text: string,
  tables: readonly RollTable[],
  rng: Rng = Math.random,
  depth = 0,
  nested: TableDraw[] = [],
): string {
  return text.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (whole, inner: string) => {
    const expr = inner.trim();
    const m = /^table\s*:\s*(.+)$/i.exec(expr);
    if (m) {
      const sub = findTable(tables, m[1]!);
      if (!sub) return `⟨table « ${m[1]!.trim()} » introuvable⟩`;
      if (depth >= TABLE_LIMITS.depth) return '⟨tirages trop imbriqués⟩';
      const d = drawFrom(sub, tables, rng, depth + 1);
      nested.push(d);
      return d.text;
    }
    try {
      return String(roll(expr, { rng }).total);
    } catch (e) {
      if (e instanceof DiceError) return whole;
      throw e;
    }
  });
}

function drawFrom(t: RollTable, tables: readonly RollTable[], rng: Rng, depth: number): TableDraw {
  const { row, total } = pickRow(t, rng);
  const nested: TableDraw[] = [];
  const text = row ? resolveInline(row.text, tables, rng, depth, nested) : '—';
  return { table: t.name, total, row, text, nested };
}

/** Tire dans une table (resolution des tirages imbriques et des jets en ligne). */
export function drawTable(
  table: RollTable,
  tables: readonly RollTable[] = [],
  rng: Rng = Math.random,
): TableDraw {
  return drawFrom(table, tables, rng, 0);
}

/**
 * Import rapide depuis du texte : une ligne par resultat.
 * « 3 | Gobelins » (poids 3), « 01-15 Rien » ou « 1–2: Rien » (plage => poids),
 * « 6 Le Passeur » (valeur unique), sinon poids 1.
 */
export function parseTableText(src: string, genId: () => string): TableRow[] {
  const rows: TableRow[] = [];
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let m = /^(\d+)\s*[-–]\s*(\d+)\s*[:.|)]?\s+(.+)$/.exec(line);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      rows.push({
        id: genId(),
        weight: Math.max(1, Math.abs(b - a) + 1),
        text: m[3]!.slice(0, TABLE_LIMITS.text),
      });
      continue;
    }
    m = /^(\d+)\s*\|\s*(.+)$/.exec(line);
    if (m) {
      rows.push({ id: genId(), weight: Math.max(1, Number(m[1])), text: m[2]!.slice(0, TABLE_LIMITS.text) });
      continue;
    }
    // « 6 Le Passeur » ou « 6: Le Passeur » : valeur unique (plage d'une case)
    m = /^\d+\s*[:.)]?\s+(.+)$/.exec(line);
    rows.push({ id: genId(), weight: 1, text: (m ? m[1]! : line).slice(0, TABLE_LIMITS.text) });
    if (rows.length >= TABLE_LIMITS.rows) break;
  }
  return rows;
}

// ======================= Paquets de cartes =======================

export interface Card {
  id: string;
  name: string;
  text: string;
  imageUrl: string | null;
}

export interface DeckState {
  cards: Card[];
  /** Cartes sorties de la pioche (en main ou defaussees). */
  drawn: string[];
  /** Cartes defaussees (sous-ensemble de drawn). */
  discard: string[];
}

export const DECK_LIMITS = { cards: 300, hand: 60 } as const;

/** Cartes restant dans la pioche. L'ordre n'est jamais stocke : le tirage est aleatoire au moment de piocher. */
export function remainingCards(d: DeckState): Card[] {
  const out = new Set(d.drawn);
  return d.cards.filter((c) => !out.has(c.id));
}

/** Pioche `n` cartes au hasard (sans remise). */
export function drawCards(
  d: DeckState,
  n: number,
  rng: Rng = Math.random,
): { cards: Card[]; state: DeckState } {
  const pool = remainingCards(d);
  const picked: Card[] = [];
  for (let i = 0; i < n && pool.length; i++) {
    const k = Math.floor(rng() * pool.length);
    picked.push(pool.splice(k, 1)[0]!);
  }
  return { cards: picked, state: { ...d, drawn: [...d.drawn, ...picked.map((c) => c.id)] } };
}

/** Defausse une carte (qui doit etre sortie de la pioche). */
export function discardCard(d: DeckState, cardId: string): DeckState {
  if (!d.drawn.includes(cardId) || d.discard.includes(cardId)) return d;
  return { ...d, discard: [...d.discard, cardId] };
}

/** Remet la defausse dans la pioche (les cartes en main restent en main). */
export function reshuffleDiscard(d: DeckState): DeckState {
  const back = new Set(d.discard);
  return { ...d, drawn: d.drawn.filter((id) => !back.has(id)), discard: [] };
}

/** Recupere toutes les cartes (mains comprises). */
export function resetDeck(d: DeckState): DeckState {
  return { ...d, drawn: [], discard: [] };
}
