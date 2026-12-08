import { DiceError } from '@onlineboard/engine';
import { type ChatMessage, type ChatRoll, GM_ROLES, type WithId } from '@onlineboard/shared';
import { EyeOff, Layers, Send, Table2, Trash2 } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { CommandError, runCommand } from '@/features/tools/commands';
import { useCommandContext } from '@/features/tools/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { Button } from '@/ui/Button';
import { type Audience, deleteMessage, PUBLIC, sendRoll, subscribeChat } from './api';
import { CHAT_HELP } from './chatCommands';
import { useTable } from './TableContext';

const DICE = [4, 6, 8, 10, 12, 20, 100];

function timeOf(m: ChatMessage): string {
  const ms = m.createdAt?.toMillis();
  return ms ? new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

/** Chiffres qui "roulent" quelques instants avant d'afficher le total. */
function ScrambledTotal({ total, animate }: { total: number; animate: boolean }) {
  const [shown, setShown] = useState(animate ? 0 : total);
  useEffect(() => {
    if (!animate) {
      setShown(total);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const spread = Math.max(6, Math.abs(total) * 1.5);
    const step = () => {
      const t = (performance.now() - start) / 550;
      if (t >= 1) {
        setShown(total);
        return;
      }
      setShown(Math.round(total + (Math.random() - 0.5) * spread * (1 - t)));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [total, animate]);
  return <>{shown}</>;
}

function DieChip({ v, f, sides }: { v: number; f?: string; sides: number | 'F' }) {
  const discarded = f?.includes('d');
  const good = f?.includes('c') || f?.includes('s');
  const bad = f?.includes('k') || f?.includes('f');
  const label = sides === 'F' ? (v > 0 ? '+' : v < 0 ? '−' : '0') : String(v);
  return (
    <span
      className={cn(
        'cut-sm inline-flex h-6 min-w-6 items-center justify-center px-1 font-mono text-[11px]',
        discarded
          ? 'bg-night-800 text-vellum-400/60 line-through'
          : good
            ? 'bg-verdigris-500/25 text-verdigris-300'
            : bad
              ? 'bg-crimson-500/20 text-crimson-500'
              : 'bg-night-700 text-vellum-100',
      )}
      title={f?.includes('x') ? 'Explosion' : undefined}
    >
      {label}
      {f?.includes('x') && '!'}
    </span>
  );
}

function RollCard({ roll, animate }: { roll: ChatRoll; animate: boolean }) {
  return (
    <div
      className={cn(
        'panel mt-1.5 p-3 [--cut:10px]',
        roll.crit === 'success' && '[--edge:var(--color-verdigris-500)]',
        roll.crit === 'failure' && '[--edge:var(--color-crimson-500)]',
      )}
    >
      <div className="flex items-end justify-between gap-3">
        <span className="font-mono text-[11px] text-vellum-400">{roll.expression}</span>
        <span
          className={cn(
            'font-display text-4xl leading-none tabular-nums',
            roll.crit === 'success'
              ? 'text-verdigris-300'
              : roll.crit === 'failure'
                ? 'text-crimson-500'
                : 'text-vellum-50',
          )}
        >
          <ScrambledTotal total={roll.total} animate={animate} />
        </span>
      </div>
      <div className="mt-2 flex flex-col gap-1.5">
        {roll.groups.map((g, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1">
            {(roll.groups.length > 1 || g.notation !== roll.expression.replace(/\s+/g, '')) && (
              <span className="mr-1 font-mono text-[10px] text-vellum-400">{g.notation}</span>
            )}
            {g.dice.map((d, j) => (
              <DieChip key={j} v={d.v} f={d.f} sides={g.sides} />
            ))}
            {g.pool && <span className="ml-1 font-mono text-[10px] text-verdigris-400">succès</span>}
          </div>
        ))}
      </div>
      {roll.crit && (
        <p
          className={cn(
            'label-mono mt-2 text-[10px]',
            roll.crit === 'success' ? 'text-verdigris-400' : 'text-crimson-500',
          )}
        >
          {roll.crit === 'success' ? 'Réussite critique' : 'Échec critique'}
        </p>
      )}
    </div>
  );
}

function MessageItem({
  m,
  onDelete,
  fresh,
}: {
  m: WithId<ChatMessage>;
  onDelete: (() => void) | null;
  fresh: boolean;
}) {
  const isPrivate = !m.visibleTo.includes('*');
  if (m.title === 'emote' && m.kind === 'text') {
    return (
      <li className="group relative px-4 py-2 text-center">
        <p className="font-display text-sm text-vellum-200 italic">
          <span style={{ color: m.color }}>{m.authorName}</span> {m.text}
        </p>
      </li>
    );
  }
  if (m.kind === 'system') {
    return (
      <li className="px-4 py-2 text-center">
        <span className="label-mono text-[10px] text-wax-300">{m.text}</span>
      </li>
    );
  }
  return (
    <li className={cn('group relative px-4 py-2.5', isPrivate && 'hatch')}>
      <div className="flex items-baseline gap-2">
        <span
          className="h-2 w-2 shrink-0 self-center [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
          style={{ background: m.color }}
        />
        <span className="truncate text-sm font-medium text-vellum-50">{m.authorName}</span>
        {isPrivate && (
          <span className="flex min-w-0 items-center gap-1 truncate font-mono text-[10px] text-lapis-400">
            <EyeOff className="h-3 w-3 shrink-0" />{' '}
            {m.whisperNames.length ? `→ ${m.whisperNames.join(', ')}` : 'privé'}
          </span>
        )}
        <span className="ml-auto shrink-0 font-mono text-[10px] text-vellum-400">{timeOf(m)}</span>
      </div>
      {m.kind === 'draw' || m.kind === 'card' ? (
        <div className="panel mt-1.5 flex gap-3 p-3 [--cut:10px] [--edge:var(--color-lapis-400)]">
          {m.kind === 'card' && m.imageUrl && (
            <img src={m.imageUrl} alt="" className="h-20 w-14 shrink-0 object-cover" loading="lazy" />
          )}
          <div className="min-w-0">
            <p className="label-mono flex items-center gap-1.5 text-[10px] text-lapis-400">
              {m.kind === 'card' ? <Layers className="h-3 w-3" /> : <Table2 className="h-3 w-3" />}
              {m.title}
            </p>
            <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap text-vellum-50 first-line:font-display first-line:text-base">
              {m.text}
            </p>
          </div>
        </div>
      ) : m.kind === 'roll' && m.roll ? (
        <>
          {m.text && <p className="mt-1 text-sm text-vellum-300">{m.text}</p>}
          <RollCard roll={m.roll} animate={fresh} />
        </>
      ) : (
        <p className="mt-0.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-vellum-200">
          {m.text}
        </p>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute top-1.5 right-2 hidden bg-night-900 p-1 text-vellum-400 group-hover:block hover:text-crimson-500"
          aria-label="Supprimer le message"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}

export function ChatPanel() {
  const { cid, uid, isGM, myName, myColor } = useTable();
  const { members } = useCampaignContext();
  const { data, error } = useSubscription<WithId<ChatMessage>[]>(`chat:${cid}:${isGM}`, (ok, ko) =>
    subscribeChat(cid, uid, isGM, ok, ko),
  );
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  const mountedAt = useRef(Date.now());

  const author = { uid, name: myName, color: myColor };
  const commandCtx = useCommandContext(author);
  const gmIds = useMemo(() => members.filter((m) => GM_ROLES.includes(m.role)).map((m) => m.id), [members]);
  const secretAudience: Audience = { visibleTo: gmIds, whisperNames: ['MJ'] };

  // Defilement automatique si l'on est deja en bas
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [data]);

  async function roll(expression: string, label = '', secret = false) {
    try {
      await sendRoll(cid, author, expression, label, secret ? secretAudience : PUBLIC);
      stick.current = true;
    } catch (e) {
      toast.error(e instanceof DiceError ? e.message : errorMessage(e));
    }
  }

  async function submit() {
    if (!input.trim()) return;
    setBusy(true);
    try {
      if ((await runCommand(input, commandCtx)) === 'help') setShowHelp(true);
      setInput('');
      stick.current = true;
    } catch (e) {
      toast.error(e instanceof CommandError ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ul
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="min-h-0 flex-1 divide-y divide-night-800 overflow-y-auto"
        aria-live="polite"
      >
        {error && <li className="p-4 text-sm text-crimson-500">{errorMessage(error)}</li>}
        {data?.length === 0 && (
          <li className="flex flex-col items-center gap-2 p-8 text-center">
            <p className="font-display text-xl text-vellum-300 italic">Le silence avant la tempête…</p>
            <p className="text-xs text-vellum-400">Écris un message ou lance un dé ci-dessous.</p>
          </li>
        )}
        {data?.map((m) => (
          <MessageItem
            key={m.id}
            m={m}
            onDelete={
              isGM || m.authorId === uid
                ? () => deleteMessage(cid, m.id).catch((e) => toast.error(errorMessage(e)))
                : null
            }
            fresh={
              (m.createdAt?.toMillis() ?? 0) > mountedAt.current - 1000 &&
              Date.now() - (m.createdAt?.toMillis() ?? 0) < 4000
            }
          />
        ))}
      </ul>

      {showHelp && (
        <div className="hatch border-t border-night-700 px-4 py-3 text-xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="label-mono">Commandes</span>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="text-vellum-400 hover:text-vellum-100"
            >
              Fermer
            </button>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {CHAT_HELP.map(([c, d]) => (
              <div key={c} className="contents">
                <dt className="font-mono text-wax-300">{c}</dt>
                <dd className="text-vellum-300">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="border-t border-night-700 p-3">
        <div className="mb-2 flex flex-wrap gap-1">
          {DICE.map((d) => (
            <button
              key={d}
              type="button"
              onClick={(e) => roll(`1d${d}`, '', e.shiftKey)}
              title={`1d${d} — Maj+clic : jet secret`}
              className="cut-sm h-8 min-w-10 bg-night-800 px-2 font-mono text-xs text-vellum-100 transition-colors hover:bg-wax-500 hover:text-vellum-50"
            >
              d{d}
            </button>
          ))}
          <button
            type="button"
            onClick={(e) => roll('2d20kh1', 'Avantage', e.shiftKey)}
            className="cut-sm h-8 bg-night-800 px-2 font-mono text-[11px] text-verdigris-400 hover:bg-night-700"
            title="2d20, garder le meilleur"
          >
            AV
          </button>
          <button
            type="button"
            onClick={(e) => roll('2d20kl1', 'Désavantage', e.shiftKey)}
            className="cut-sm h-8 bg-night-800 px-2 font-mono text-[11px] text-crimson-500 hover:bg-night-700"
            title="2d20, garder le pire"
          >
            DÉS
          </button>
        </div>
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={input.includes('\n') ? 3 : 1}
            maxLength={2000}
            placeholder="Message, /r 1d20+5, /table Nom…"
            aria-label="Message"
            className="max-h-32 min-h-10 flex-1 resize-none bg-night-950/60 px-3 py-2.5 text-sm text-vellum-50 shadow-[inset_0_-1px_0_var(--color-night-600)] outline-none placeholder:text-vellum-400/60 focus:shadow-[inset_0_-2px_0_var(--color-wax-400)]"
          />
          <Button variant="primary" size="icon" loading={busy} onClick={submit} aria-label="Envoyer">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-1.5 font-mono text-[10px] text-vellum-400">
          Maj+clic sur un dé : jet secret · /aide
        </p>
      </div>
    </div>
  );
}
