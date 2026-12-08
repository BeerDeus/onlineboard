export type ChatCommand =
  | { kind: 'text'; text: string }
  | { kind: 'roll'; expression: string; label: string; secret: boolean }
  | { kind: 'whisper'; target: string; text: string }
  | { kind: 'table'; name: string; secret: boolean }
  | { kind: 'card'; deck: string; count: number }
  | { kind: 'emote'; text: string }
  | { kind: 'help' }
  | { kind: 'error'; message: string };

export const CHAT_HELP = [
  ['/r 1d20+5 # Attaque', 'Lancer des dés (libellé optionnel après #)'],
  ['/gr 2d6', 'Jet secret, visible par toi et le MJ'],
  ['/w Nom message', 'Chuchoter à un membre'],
  ['/table Nom', 'Tirer dans une table aléatoire (/gt : en secret)'],
  ['/pioche Paquet 2', 'Piocher des cartes dans sa main'],
  ['/me salue la foule', 'Action de ton personnage'],
  ['/aide', 'Afficher cette aide'],
] as const;

/** Interprete une saisie du chat. */
export function parseChatInput(raw: string): ChatCommand {
  const input = raw.trim();
  if (!input) return { kind: 'error', message: 'Message vide.' };
  if (!input.startsWith('/')) return { kind: 'text', text: input };

  const [head = '', ...restParts] = input.slice(1).split(/\s+/);
  const rest = input.slice(1 + head.length).trim();
  const cmd = head.toLowerCase();

  if (cmd === 'r' || cmd === 'roll' || cmd === 'gr' || cmd === 'gmroll') {
    if (!rest) return { kind: 'error', message: 'Précise une expression, ex. /r 1d20+3' };
    const hash = rest.indexOf('#');
    const expression = (hash >= 0 ? rest.slice(0, hash) : rest).trim();
    const label = hash >= 0 ? rest.slice(hash + 1).trim() : '';
    if (!expression) return { kind: 'error', message: 'Expression de dés manquante.' };
    return { kind: 'roll', expression, label, secret: cmd === 'gr' || cmd === 'gmroll' };
  }
  if (cmd === 'w' || cmd === 'whisper') {
    const [target, ...words] = restParts;
    if (!target || !words.length) return { kind: 'error', message: 'Usage : /w Nom message' };
    return { kind: 'whisper', target, text: words.join(' ') };
  }
  if (cmd === 'table' || cmd === 't' || cmd === 'gt' || cmd === 'gtable') {
    if (!rest) return { kind: 'error', message: 'Usage : /table Nom de la table' };
    return { kind: 'table', name: rest, secret: cmd === 'gt' || cmd === 'gtable' };
  }
  if (cmd === 'pioche' || cmd === 'draw') {
    const m = /^(.*?)(?:\s+(\d+))?$/.exec(rest);
    const deck = m?.[1]?.trim() ?? '';
    if (!deck) return { kind: 'error', message: 'Usage : /pioche Paquet [nombre]' };
    return { kind: 'card', deck, count: Math.min(5, Math.max(1, Number(m?.[2] ?? 1))) };
  }
  if (cmd === 'me' || cmd === 'em') {
    if (!rest) return { kind: 'error', message: 'Usage : /me action' };
    return { kind: 'emote', text: rest };
  }
  if (cmd === 'aide' || cmd === 'help' || cmd === '?') return { kind: 'help' };
  return { kind: 'error', message: `Commande inconnue : /${head}. Tape /aide.` };
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Trouve un membre par debut de nom (insensible aux accents / a la casse). */
export function findMemberByName<T extends { displayName: string }>(members: T[], query: string): T | null {
  const q = norm(query);
  return (
    members.find((m) => norm(m.displayName) === q) ??
    members.find((m) => norm(m.displayName).startsWith(q)) ??
    members.find((m) => norm(m.displayName.split(/\s+/)[0] ?? '') === q) ??
    null
  );
}
