/**
 * Graphe de scenario : chapitres, scenes narratives, evenements et fins, relies par des liens orientes.
 * Logique pure (le stockage est un document par noeud : scenario/{nodeId}).
 */

export const SCENARIO_KINDS = ['chapter', 'scene', 'event', 'ending'] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];
export const SCENARIO_KIND_LABELS: Record<ScenarioKind, string> = {
  chapter: 'Chapitre',
  scene: 'Scène',
  event: 'Événement',
  ending: 'Dénouement',
};

export type ScenarioStatus = 'todo' | 'active' | 'done' | 'skipped';
export const SCENARIO_STATUS_LABELS: Record<ScenarioStatus, string> = {
  todo: 'À jouer',
  active: 'En cours',
  done: 'Jouée',
  skipped: 'Écartée',
};

export interface ScenarioLink {
  to: string;
  /** Condition / choix menant a la suite (« si les PJ fuient »). */
  label: string;
}

export interface ScenarioNode {
  title: string;
  kind: ScenarioKind;
  x: number;
  y: number;
  links: ScenarioLink[];
  status: ScenarioStatus;
  /** Carte a activer. */
  sceneId: string | null;
  /** Entrees du journal revelees au lancement. */
  journalIds: string[];
  /** PNJ / creatures presents. */
  actorIds: string[];
  /** Notes du MJ. */
  notes: string;
}

export const SCENARIO_LIMITS = { nodes: 200, links: 12, title: 120, notes: 8000, refs: 20 } as const;

type Graph = Record<string, ScenarioNode>;

/** Suites possibles d'un noeud (liens vers des noeuds existants). */
export function nextNodes(g: Graph, id: string): Array<{ id: string; label: string }> {
  return (g[id]?.links ?? []).filter((l) => g[l.to]).map((l) => ({ id: l.to, label: l.label }));
}

/** Noeuds qui menent a `id`. */
export function previousNodes(g: Graph, id: string): string[] {
  return Object.entries(g)
    .filter(([, n]) => n.links.some((l) => l.to === id))
    .map(([k]) => k);
}

/** Noeuds de depart (sans predecesseur). */
export function rootNodes(g: Graph): string[] {
  const targets = new Set(Object.values(g).flatMap((n) => n.links.map((l) => l.to)));
  return Object.keys(g).filter((id) => !targets.has(id));
}

/** Ajoute un lien (sans doublon, sans boucle sur soi-meme). */
export function addLink(n: ScenarioNode, to: string, label = '', selfId?: string): ScenarioNode {
  if (to === selfId || n.links.some((l) => l.to === to) || n.links.length >= SCENARIO_LIMITS.links) return n;
  return { ...n, links: [...n.links, { to, label: label.slice(0, 80) }] };
}

export function removeLink(n: ScenarioNode, to: string): ScenarioNode {
  return { ...n, links: n.links.filter((l) => l.to !== to) };
}

/** Noeuds a modifier quand `id` est supprime (liens entrants retires). */
export function unlinkEverywhere(g: Graph, id: string): Record<string, ScenarioLink[]> {
  const out: Record<string, ScenarioLink[]> = {};
  for (const [k, n] of Object.entries(g)) {
    if (k !== id && n.links.some((l) => l.to === id)) out[k] = n.links.filter((l) => l.to !== id);
  }
  return out;
}

/**
 * Lancer un noeud : il devient « En cours », les noeuds precedemment en cours passent « Jouée ».
 * Renvoie uniquement les statuts qui changent.
 */
export function launchStatuses(g: Graph, id: string): Record<string, ScenarioStatus> {
  const out: Record<string, ScenarioStatus> = {};
  if (!g[id]) return out;
  for (const [k, n] of Object.entries(g)) {
    if (k !== id && n.status === 'active') out[k] = 'done';
  }
  if (g[id]!.status !== 'active') out[id] = 'active';
  return out;
}

/** Progression : noeuds joues / total (hors ecartes). */
export function progress(g: Graph): { done: number; total: number } {
  const list = Object.values(g).filter((n) => n.status !== 'skipped');
  return { done: list.filter((n) => n.status === 'done').length, total: list.length };
}

/** Position libre pour un nouveau noeud a droite d'un noeud existant. */
export function placeAfter(g: Graph, from: string | null, w = 260, h = 140): { x: number; y: number } {
  const base = from && g[from] ? g[from]! : null;
  const x = base ? base.x + w + 80 : 0;
  let y = base ? base.y : 0;
  const taken = (yy: number) => Object.values(g).some((n) => Math.abs(n.x - x) < w && Math.abs(n.y - yy) < h);
  for (let i = 0; i < 50 && taken(y); i++) y += h + 20;
  return { x, y };
}
