import { remainingCards } from '@onlineboard/engine';
import type { DeckCard, DeckDoc, Hand, WithId } from '@onlineboard/shared';
import { ChevronDown, Dices, Gift, Hand as HandIcon, Layers, Send, Table2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AutomationQuick } from '@/features/automation/AutomationQuick';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { discardFromHand, drawToHand, sendCard, sendDraw, subscribeHands } from '@/features/tools/api';
import { drawFromTable } from '@/features/tools/commands';
import { useCommandContext, useHand } from '@/features/tools/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { useTable } from './TableContext';

export function ToolsPanel() {
  const { uid, isGM, myName, myColor } = useTable();
  const ctx = useCommandContext({ uid, name: myName, color: myColor });
  const decks = ctx.decks.filter((d) => isGM || d.public || d.drawn.length);
  return (
    <div className="flex flex-col gap-6 p-4">
      <section>
        <p className="label-mono mb-2 flex items-center gap-1.5 text-wax-400">
          <Table2 className="h-3.5 w-3.5" /> Tables aléatoires
        </p>
        {ctx.tables.length === 0 ? (
          <p className="text-xs text-vellum-400">
            {isGM
              ? 'Crée des tables dans l’atelier « Tables & paquets ».'
              : 'Aucune table partagée par le MJ.'}
          </p>
        ) : (
          <ul className="flex flex-col">
            {ctx.tables.map((t) => (
              <li key={t.id} className="flex items-center gap-2 border-t border-night-800 py-1.5">
                <span className="min-w-0 flex-1 truncate text-sm text-vellum-200">{t.name}</span>
                <span className="font-mono text-[10px] text-vellum-400">
                  {t.formula ?? `${t.rows.length}`}
                </span>
                <button
                  type="button"
                  onClick={(e) =>
                    drawFromTable(ctx, t.name, isGM && e.shiftKey).catch((err) =>
                      toast.error(errorMessage(err)),
                    )
                  }
                  title={isGM ? 'Tirer — Maj+clic : en secret' : 'Tirer'}
                  aria-label={`Tirer dans ${t.name}`}
                  className="cut-sm flex h-7 w-7 items-center justify-center bg-night-800 text-wax-400 hover:bg-wax-500 hover:text-vellum-50"
                >
                  <Dices className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="label-mono mb-2 flex items-center gap-1.5 text-wax-400">
          <Layers className="h-3.5 w-3.5" /> Paquets de cartes
        </p>
        {decks.length === 0 ? (
          <p className="text-xs text-vellum-400">
            {isGM ? 'Crée des paquets dans l’atelier « Tables & paquets ».' : 'Aucun paquet à piocher.'}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {decks.map((d) => (
              <DeckBlock key={d.id} deck={d} />
            ))}
          </div>
        )}
      </section>
      {isGM && <AutomationQuick />}
    </div>
  );
}

function DeckBlock({ deck }: { deck: WithId<DeckDoc> }) {
  const { cid, uid, isGM, myName, myColor } = useTable();
  const { members } = useCampaignContext();
  const author = { uid, name: myName, color: myColor };
  const hand = useHand(cid, deck.id, uid).data?.cards ?? [];
  const hands = useSubscription<WithId<Hand>[]>(isGM ? `hands:${cid}:${deck.id}` : null, (ok, ko) =>
    subscribeHands(cid, deck.id, ok, ko),
  ).data;
  const [open, setOpen] = useState<string | null>(null);
  const left = remainingCards(deck).length;
  const byId = new Map(deck.cards.map((c) => [c.id, c]));
  const canDraw = (isGM || deck.public) && left > 0;
  const players = members.filter((m) => m.role === 'player');

  const draw = async (to = uid) => {
    try {
      const got = await drawToHand(cid, deck.id, to, 1);
      const who = members.find((m) => m.id === to)?.displayName;
      await sendDraw(
        cid,
        author,
        deck.name,
        to === uid ? 'pioche une carte' : `distribue une carte à ${who}`,
      );
      if (to === uid && got[0]) toast.success(`Tu pioches : ${got[0].name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const play = async (c: DeckCard, show: boolean) => {
    try {
      await discardFromHand(cid, deck.id, uid, [c.id]);
      if (show) await sendCard(cid, author, deck.name, c, 'Carte jouée');
      else await sendDraw(cid, author, deck.name, 'défausse une carte');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="panel p-3 [--cut:10px]">
      <div className="flex items-center gap-3">
        <div className="relative h-14 w-10 shrink-0">
          {[2, 1, 0].map((k) => (
            <div
              key={k}
              className="absolute inset-0 border border-night-600 bg-night-800 bg-cover bg-center"
              style={{
                transform: `translate(${k * 2}px, ${-k * 2}px)`,
                backgroundImage: deck.backUrl ? `url(${deck.backUrl})` : undefined,
                opacity: left > k ? 1 : 0.25,
              }}
            />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base text-vellum-50">{deck.name}</p>
          <p className="font-mono text-[10px] text-vellum-400">
            {left} en pioche · {deck.discard.length} défaussée{deck.discard.length > 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="primary" disabled={!canDraw} onClick={() => draw()}>
            Piocher
          </Button>
          {isGM && players.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label={`Distribuer ${deck.name}`} disabled={!left}>
                  <Gift className="h-4 w-4" />
                </Button>
              </MenuTrigger>
              <MenuContent>
                {players.map((p) => (
                  <MenuItem key={p.id} onSelect={() => draw(p.id)}>
                    Donner une carte à {p.displayName}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>

      {hand.length > 0 && (
        <div className="mt-3 border-t border-night-700 pt-2">
          <p className="label-mono mb-1.5 flex items-center gap-1 text-[10px] text-lapis-400">
            <HandIcon className="h-3 w-3" /> Ma main ({hand.length})
          </p>
          <ul className="flex flex-col gap-1">
            {hand.map((id) => {
              const c = byId.get(id);
              if (!c) return null;
              const isOpen = open === id;
              return (
                <li key={id} className="bg-night-950/40">
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : id)}
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left"
                    aria-expanded={isOpen}
                  >
                    {c.imageUrl ? (
                      <img src={c.imageUrl} alt="" className="h-9 w-6 object-cover" />
                    ) : (
                      <span className="h-9 w-6 border border-night-600 bg-night-800" />
                    )}
                    <span className="flex-1 truncate text-sm text-vellum-100">{c.name}</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 text-vellum-400 transition-transform',
                        isOpen && 'rotate-180',
                      )}
                    />
                  </button>
                  {isOpen && (
                    <div className="flex flex-col gap-2 px-2 pb-2">
                      {c.imageUrl && (
                        <img src={c.imageUrl} alt={c.name} className="max-h-56 self-center object-contain" />
                      )}
                      {c.text && <p className="text-xs whitespace-pre-wrap text-vellum-300">{c.text}</p>}
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          icon={<Send className="h-3.5 w-3.5" />}
                          onClick={() => play(c, true)}
                        >
                          Jouer
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => play(c, false)}
                        >
                          Défausser
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isGM && hands && hands.some((h) => h.id !== uid && h.cards.length) && (
        <div className="mt-3 border-t border-night-700 pt-2">
          <p className="label-mono mb-1.5 text-[10px]">Mains des joueurs</p>
          <ul className="flex flex-col gap-1">
            {hands
              .filter((h) => h.id !== uid && h.cards.length)
              .map((h) => {
                const m = members.find((x) => x.id === h.id);
                return (
                  <li key={h.id} className="flex items-center gap-2 text-xs text-vellum-300">
                    <Avatar name={m?.displayName ?? '?'} src={m?.photoURL} size={20} color={m?.color} />
                    <span className="flex-1 truncate">{m?.displayName ?? 'Ancien membre'}</span>
                    <span className="truncate font-mono text-[10px] text-vellum-400">
                      {h.cards.map((x) => byId.get(x)?.name ?? '?').join(', ')}
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </div>
  );
}
