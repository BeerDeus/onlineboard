/**
 * Texte riche du journal : un sous-ensemble de Markdown, analyse en arbre pur
 * (aucun HTML brut n'est jamais injecte : le rendu se fait composant par composant).
 *
 * Blocs     : # titre (1 a 3), > citation, - liste, 1. liste numerotee, --- filet,
 *             ![legende](https://image), paragraphes.
 * Sections  : :::secret[id] Titre ... :::   (visibles du MJ seulement tant qu'elles ne sont pas revelees)
 *             :::revealed[id] Titre ... ::: (forme publiee d'une section revelee)
 * En ligne  : **gras**, *italique*, [[1d20+3]] ou [[1d20+3|Attaque]] (bouton de jet),
 *             @[Nom] (renvoi vers un personnage ou une page), [texte](https://lien).
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b'; c: Inline[] }
  | { t: 'i'; c: Inline[] }
  | { t: 'roll'; expr: string; label: string }
  | { t: 'mention'; name: string }
  | { t: 'link'; href: string; c: Inline[] };

export type RichBlock =
  | { t: 'h'; level: 1 | 2 | 3; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'quote'; c: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'ol'; items: Inline[][] }
  | { t: 'hr' }
  | { t: 'img'; url: string; alt: string }
  | { t: 'section'; id: string; title: string; secret: boolean; blocks: RichBlock[] };

const SAFE_URL = /^https:\/\/[^\s"'<>]+$/i;
export const isSafeUrl = (u: string) => SAFE_URL.test(u.trim());

// ======================= En ligne =======================

/** Analyse le texte d'une ligne en noeuds en ligne. */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf });
    buf = '';
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    // Jet [[expr|libelle]]
    let m = /^\[\[([^\]|]{1,200})(?:\|([^\]]{0,80}))?\]\]/.exec(rest);
    if (m) {
      flush();
      const expr = m[1]!.trim();
      out.push({ t: 'roll', expr, label: (m[2] ?? '').trim() || expr });
      i += m[0].length;
      continue;
    }
    // Renvoi @[Nom]
    m = /^@\[([^\]]{1,80})\]/.exec(rest);
    if (m) {
      flush();
      out.push({ t: 'mention', name: m[1]!.trim() });
      i += m[0].length;
      continue;
    }
    // Lien [texte](https://...)
    m = /^\[([^\]]{1,200})\]\(([^)\s]{1,2048})\)/.exec(rest);
    if (m && isSafeUrl(m[2]!)) {
      flush();
      out.push({ t: 'link', href: m[2]!, c: parseInline(m[1]!) });
      i += m[0].length;
      continue;
    }
    // **gras**
    m = /^\*\*(?=\S)([\s\S]*?\S)\*\*/.exec(rest);
    if (m) {
      flush();
      out.push({ t: 'b', c: parseInline(m[1]!) });
      i += m[0].length;
      continue;
    }
    // *italique* ou _italique_
    m = /^([*_])(?=\S)([\s\S]*?\S)\1(?![*_])/.exec(rest);
    if (m) {
      flush();
      out.push({ t: 'i', c: parseInline(m[2]!) });
      i += m[0].length;
      continue;
    }
    // Echappement \*
    if (src[i] === '\\' && i + 1 < src.length && /[*_[\]@\\]/.test(src[i + 1]!)) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    buf += src[i];
    i++;
  }
  flush();
  return out;
}

/** Texte brut d'une liste de noeuds (apercus, recherche). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.t) {
        case 'text':
          return n.v;
        case 'roll':
          return n.label;
        case 'mention':
          return n.name;
        default:
          return inlineText(n.c);
      }
    })
    .join('');
}

// ======================= Blocs =======================

const SECTION_OPEN = /^:::(secret|revealed)(?:\[([a-z0-9]{1,16})\])?\s*(.*)$/i;

/** Analyse un document complet. */
export function parseRich(source: string): RichBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const [blocks] = parseLines(lines, 0, false);
  return blocks;
}

function parseLines(lines: string[], start: number, inSection: boolean): [RichBlock[], number] {
  const blocks: RichBlock[] = [];
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) });
    para = [];
  };
  let i = start;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (inSection && trimmed === ':::') {
      flushPara();
      return [blocks, i + 1];
    }
    const sec = SECTION_OPEN.exec(trimmed);
    if (sec && !inSection) {
      flushPara();
      const [inner, next] = parseLines(lines, i + 1, true);
      blocks.push({
        t: 'section',
        id: (sec[2] ?? '').toLowerCase(),
        title: sec[3]!.trim(),
        secret: sec[1]!.toLowerCase() === 'secret',
        blocks: inner,
      });
      i = next;
      continue;
    }
    if (!trimmed) {
      flushPara();
      i++;
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (h) {
      flushPara();
      blocks.push({ t: 'h', level: h[1]!.length as 1 | 2 | 3, c: parseInline(h[2]!) });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushPara();
      blocks.push({ t: 'hr' });
      i++;
      continue;
    }
    const img = /^!\[([^\]]{0,200})\]\(([^)\s]+)\)$/.exec(trimmed);
    if (img && isSafeUrl(img[2]!)) {
      flushPara();
      blocks.push({ t: 'img', alt: img[1]!, url: img[2]! });
      i++;
      continue;
    }
    if (trimmed.startsWith('>')) {
      flushPara();
      const q: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        q.push(lines[i]!.trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ t: 'quote', c: parseInline(q.join('\n')) });
      continue;
    }
    const ul = /^[-*]\s+/;
    const ol = /^\d{1,3}[.)]\s+/;
    if (ul.test(trimmed) || ol.test(trimmed)) {
      flushPara();
      const ordered = ol.test(trimmed);
      const re = ordered ? ol : ul;
      const items: Inline[][] = [];
      while (i < lines.length && re.test(lines[i]!.trim())) {
        items.push(parseInline(lines[i]!.trim().replace(re, '')));
        i++;
      }
      blocks.push(ordered ? { t: 'ol', items } : { t: 'ul', items });
      continue;
    }
    para.push(trimmed);
    i++;
  }
  flushPara();
  return [blocks, i];
}

// ======================= Sections secretes =======================

export interface SecretSection {
  id: string;
  title: string;
}

/** Donne un identifiant stable a chaque section secrete qui n'en a pas. */
export function ensureSecretIds(source: string, gen: () => string): string {
  const used = new Set<string>();
  return source
    .split('\n')
    .map((line) => {
      const m = SECTION_OPEN.exec(line.trim());
      if (!m) return line;
      let id = (m[2] ?? '').toLowerCase();
      let guard = 0;
      while (!id || used.has(id)) {
        id =
          gen()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .slice(0, 16) || `s${guard}`;
        if (++guard > 50) id = `s${used.size}x${guard}`;
      }
      used.add(id);
      // Dans la source du MJ, toute section reste "secret" (la revelation est un etat a part)
      return `:::secret[${id}] ${m[3]!.trim()}`.trimEnd();
    })
    .join('\n');
}

/** Liste des sections secretes d'un document source. */
export function secretSections(source: string): SecretSection[] {
  const out: SecretSection[] = [];
  for (const line of source.split('\n')) {
    const m = SECTION_OPEN.exec(line.trim());
    if (m) out.push({ id: (m[2] ?? '').toLowerCase(), title: m[3]!.trim() });
  }
  return out;
}

/**
 * Version publiee pour les joueurs : les sections non revelees disparaissent
 * entierement (le texte n'est jamais envoye), les autres deviennent :::revealed.
 */
export function publicSource(source: string, revealed: readonly string[]): string {
  const keep = new Set(revealed.map((r) => r.toLowerCase()));
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let skipping = false;
  let inSection = false;
  for (const line of lines) {
    const t = line.trim();
    if (inSection) {
      if (t === ':::') {
        inSection = false;
        if (!skipping) out.push(':::');
        skipping = false;
        continue;
      }
      if (!skipping) out.push(line);
      continue;
    }
    const m = SECTION_OPEN.exec(t);
    if (m) {
      inSection = true;
      const id = (m[2] ?? '').toLowerCase();
      skipping = !id || !keep.has(id);
      if (!skipping) out.push(`:::revealed[${id}] ${m[3]!.trim()}`.trimEnd());
      continue;
    }
    out.push(line);
  }
  // Section non fermee : on ferme proprement celle qui est publiee
  if (inSection && !skipping) out.push(':::');
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Apercu textuel court (liste du journal). */
export function excerpt(source: string, max = 140): string {
  const flat: string[] = [];
  const walk = (blocks: RichBlock[]) => {
    for (const b of blocks) {
      if (b.t === 'p' || b.t === 'quote' || b.t === 'h') flat.push(inlineText(b.c));
      else if (b.t === 'ul' || b.t === 'ol') flat.push(...b.items.map(inlineText));
      else if (b.t === 'section' && !b.secret) walk(b.blocks);
    }
  };
  walk(parseRich(source));
  const s = flat.join(' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
