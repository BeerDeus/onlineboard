import { type Inline, parseRich, type RichBlock } from '@onlineboard/engine';
import { Dices, EyeOff, Sparkles, Table2 } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { cn } from '@/lib/cn';

export interface RichTextActions {
  /** Clic sur un bouton de jet [[expr]]. Absent = jets affiches mais inactifs. */
  onRoll?: (expression: string, label: string) => void;
  /** Clic sur un renvoi @[Nom]. */
  onMention?: (name: string) => void;
  /** Renvois resolus (sinon affiches en italique gris). */
  knownNames?: Set<string>;
  /** Etat de revelation des sections (vue MJ). */
  revealed?: readonly string[];
}

function renderInline(nodes: Inline[], a: RichTextActions, key = ''): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}${i}`;
    switch (n.t) {
      case 'text':
        return <span key={k}>{n.v}</span>;
      case 'b':
        return (
          <strong key={k} className="font-semibold text-vellum-50">
            {renderInline(n.c, a, `${k}-`)}
          </strong>
        );
      case 'i':
        return (
          <em key={k} className="font-display italic">
            {renderInline(n.c, a, `${k}-`)}
          </em>
        );
      case 'link':
        return (
          <a
            key={k}
            href={n.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-lapis-400 underline decoration-dotted underline-offset-2 hover:text-vellum-50"
          >
            {renderInline(n.c, a, `${k}-`)}
          </a>
        );
      case 'roll': {
        const table = /^table\s*:\s*(.+)$/i.exec(n.expr)?.[1]?.trim();
        const label = table && n.label === n.expr ? table : n.label;
        return (
          <button
            key={k}
            type="button"
            disabled={!a.onRoll}
            onClick={(e) => {
              e.stopPropagation();
              a.onRoll?.(n.expr, n.label);
            }}
            title={table ? `Tirer dans la table ${table}` : `Lancer ${n.expr}`}
            className="cut-sm mx-0.5 inline-flex translate-y-[-1px] items-center gap-1 bg-wax-500/15 px-1.5 py-px align-middle font-mono text-[12px] text-wax-300 shadow-[inset_0_0_0_1px_rgb(236_106_74/0.45)] hover:bg-wax-500/30 disabled:cursor-default disabled:hover:bg-wax-500/15"
          >
            {table ? <Table2 className="h-3 w-3" /> : <Dices className="h-3 w-3" />}
            {label}
          </button>
        );
      }
      case 'mention': {
        const known = a.knownNames?.has(n.name.toLowerCase()) ?? false;
        return (
          <button
            key={k}
            type="button"
            disabled={!known || !a.onMention}
            onClick={() => a.onMention?.(n.name)}
            className={cn(
              'font-display italic',
              known
                ? 'text-ochre-400 underline decoration-ochre-400/40 underline-offset-2 hover:text-vellum-50'
                : 'cursor-default text-vellum-400',
            )}
          >
            {n.name}
          </button>
        );
      }
      default:
        return null;
    }
  });
}

function Block({ b, a }: { b: RichBlock; a: RichTextActions }) {
  switch (b.t) {
    case 'h': {
      const cls =
        b.level === 1
          ? 'mt-2 text-3xl text-vellum-50'
          : b.level === 2
            ? 'mt-2 text-2xl text-vellum-50'
            : 'label-mono mt-1 text-wax-400';
      const content = renderInline(b.c, a);
      return b.level === 1 ? (
        <h2 className={cls}>{content}</h2>
      ) : b.level === 2 ? (
        <h3 className={cls}>{content}</h3>
      ) : (
        <h4 className={cls}>{content}</h4>
      );
    }
    case 'p':
      return <p className="whitespace-pre-line">{renderInline(b.c, a)}</p>;
    case 'quote':
      return (
        <blockquote className="border-l-2 border-ochre-400/60 bg-night-950/40 py-2 pr-3 pl-4 font-display text-[1.05em] whitespace-pre-line text-vellum-200 italic">
          {renderInline(b.c, a)}
        </blockquote>
      );
    case 'ul':
    case 'ol': {
      const Tag = b.t === 'ul' ? 'ul' : 'ol';
      return (
        <Tag className={cn('flex flex-col gap-1 pl-5', b.t === 'ul' ? 'list-[square]' : 'list-decimal')}>
          {b.items.map((it, i) => (
            <li key={i} className="marker:text-wax-400">
              {renderInline(it, a)}
            </li>
          ))}
        </Tag>
      );
    }
    case 'hr':
      return <div className="rule-double my-2" />;
    case 'img':
      return (
        <figure className="panel p-1 [--cut:12px]">
          <img src={b.url} alt={b.alt} className="max-h-[28rem] w-full object-contain" loading="lazy" />
          {b.alt && (
            <figcaption className="px-2 py-1.5 font-mono text-[11px] text-vellum-400">{b.alt}</figcaption>
          )}
        </figure>
      );
    case 'section': {
      const shown = !b.secret || (a.revealed?.includes(b.id) ?? false);
      return (
        <section
          className={cn(
            'relative flex flex-col gap-3 border px-4 pt-6 pb-4',
            b.secret
              ? shown
                ? 'border-verdigris-500/50 bg-verdigris-500/5'
                : 'hatch border-dashed border-crimson-500/50'
              : 'border-ochre-400/40 bg-ochre-400/5',
          )}
        >
          <span
            className={cn(
              'absolute -top-2.5 left-3 flex items-center gap-1 bg-night-900 px-1.5 font-mono text-[10px] tracking-[0.12em] uppercase',
              b.secret ? (shown ? 'text-verdigris-400' : 'text-crimson-500') : 'text-ochre-400',
            )}
          >
            {b.secret ? (
              shown ? (
                <Sparkles className="h-3 w-3" />
              ) : (
                <EyeOff className="h-3 w-3" />
              )
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            {b.secret ? (shown ? 'Révélé' : 'Secret MJ') : 'Révélé'}
            {b.title && <span className="normal-case tracking-normal text-vellum-200"> · {b.title}</span>}
          </span>
          {b.blocks.map((x, i) => (
            <Block key={i} b={x} a={a} />
          ))}
        </section>
      );
    }
    default:
      return null;
  }
}

/** Affiche un document du journal (source ou version publiee). */
export function RichText({
  source,
  className,
  ...actions
}: RichTextActions & { source: string; className?: string }) {
  const blocks = useMemo(() => parseRich(source), [source]);
  if (!blocks.length) return <p className="text-sm text-vellum-400 italic">Page vierge.</p>;
  return (
    <div className={cn('flex flex-col gap-3 text-[15px] leading-relaxed text-vellum-100', className)}>
      {blocks.map((b, i) => (
        <Block key={i} b={b} a={actions} />
      ))}
    </div>
  );
}
