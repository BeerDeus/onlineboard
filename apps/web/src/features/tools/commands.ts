import { DiceError, drawTable, findTable } from '@onlineboard/engine';
import type { DeckDoc, RollTableDoc, WithId } from '@onlineboard/shared';
import { type Audience, type Author, PUBLIC, sendRoll, sendText } from '../table/api';
import { findMemberByName, parseChatInput } from '../table/chatCommands';
import { asRollTable, drawToHand, sendDraw, sendEmote } from './api';

export interface CommandContext {
  cid: string;
  author: Author;
  members: Array<{ id: string; displayName: string }>;
  gmIds: string[];
  tables: WithId<RollTableDoc>[];
  decks: WithId<DeckDoc>[];
  /** Contexte de fiche pour les references @… des jets. */
  rollContext?: Record<string, unknown>;
}

export class CommandError extends Error {}

const secretAudience = (ctx: CommandContext): Audience => ({ visibleTo: ctx.gmIds, whisperNames: ['MJ'] });

/** Tire dans une table par nom et publie le resultat. */
export async function drawFromTable(ctx: CommandContext, name: string, secret = false) {
  const t = findTable(ctx.tables, name);
  if (!t) throw new CommandError(`Aucune table « ${name} » accessible.`);
  const d = drawTable(
    asRollTable(t),
    ctx.tables.map((x) => asRollTable(x)),
  );
  const head = d.total !== null ? `[${d.total}] ` : '';
  await sendDraw(ctx.cid, ctx.author, t.name, `${head}${d.text}`, secret ? secretAudience(ctx) : PUBLIC);
  return d;
}

/**
 * Execute une saisie de chat / une macro. Les macros peuvent enchainer plusieurs commandes (une par ligne).
 * Renvoie 'help' si l'aide doit etre affichee.
 */
export async function runCommand(raw: string, ctx: CommandContext): Promise<'help' | undefined> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // Un message multi-lignes sans commande reste un seul message
  const batch = lines.length > 1 && lines.every((l) => l.startsWith('/')) ? lines : [raw];
  let help = false;
  for (const line of batch) {
    const cmd = parseChatInput(line);
    switch (cmd.kind) {
      case 'error':
        throw new CommandError(cmd.message);
      case 'help':
        help = true;
        break;
      case 'text':
        await sendText(ctx.cid, ctx.author, cmd.text);
        break;
      case 'emote':
        await sendEmote(ctx.cid, ctx.author, cmd.text);
        break;
      case 'roll':
        try {
          await sendRoll(
            ctx.cid,
            ctx.author,
            cmd.expression,
            cmd.label,
            cmd.secret ? secretAudience(ctx) : PUBLIC,
            ctx.rollContext,
          );
        } catch (e) {
          if (e instanceof DiceError) throw new CommandError(e.message);
          throw e;
        }
        break;
      case 'whisper': {
        const target = findMemberByName(ctx.members, cmd.target);
        if (!target) throw new CommandError(`Personne ne s’appelle « ${cmd.target} » à cette table.`);
        await sendText(ctx.cid, ctx.author, cmd.text, {
          visibleTo: [target.id],
          whisperNames: [target.displayName],
        });
        break;
      }
      case 'table':
        await drawFromTable(ctx, cmd.name, cmd.secret);
        break;
      case 'card': {
        const deck = findTable(ctx.decks, cmd.deck);
        if (!deck) throw new CommandError(`Aucun paquet « ${cmd.deck} ».`);
        const cards = await drawToHand(ctx.cid, deck.id, ctx.author.uid, cmd.count);
        await sendDraw(
          ctx.cid,
          ctx.author,
          deck.name,
          cards.length > 1 ? `pioche ${cards.length} cartes` : 'pioche une carte',
        );
        break;
      }
    }
  }
  return help ? 'help' : undefined;
}
