import { excerpt, publicSource, secretSections } from '@onlineboard/engine';
import { JOURNAL_KIND_LABELS, type JournalEntry, type JournalKind, type WithId } from '@onlineboard/shared';
import {
  Bold,
  Check,
  Dices,
  Eye,
  EyeOff,
  Heading2,
  ImagePlus,
  Italic,
  List,
  Lock,
  MonitorUp,
  Quote,
  Trash2,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { Spinner } from '@/ui/Spinner';
import { deleteEntry, type GMEntryDraft, saveGMEntry, saveNote, showToPlayers } from './api';
import { type MentionTarget, useJournalRoll, useJournalSecret } from './hooks';
import { RichText } from './RichText';

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

function SaveIndicator({ state }: { state: SaveState }) {
  const map: Record<SaveState, [string, string]> = {
    saved: ['Enregistré', 'text-verdigris-400'],
    dirty: ['Modifié…', 'text-ochre-400'],
    saving: ['Enregistrement…', 'text-vellum-300'],
    error: ['Échec de l’enregistrement', 'text-crimson-500'],
  };
  const [label, cls] = map[state];
  return (
    <span className={cn('flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]', cls)}>
      {state === 'saving' ? (
        <Spinner className="h-3 w-3" />
      ) : state === 'saved' ? (
        <Check className="h-3 w-3" />
      ) : null}
      {label}
    </span>
  );
}

/** Insere une syntaxe autour de la selection d'une zone de texte. */
function wrapSelection(
  el: HTMLTextAreaElement | null,
  value: string,
  set: (v: string) => void,
  before: string,
  after = '',
  placeholder = '',
) {
  if (!el) {
    set(`${value}${before}${placeholder}${after}`);
    return;
  }
  const s = el.selectionStart;
  const e = el.selectionEnd;
  const sel = value.slice(s, e) || placeholder;
  const next = value.slice(0, s) + before + sel + after + value.slice(e);
  set(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(s + before.length, s + before.length + sel.length);
  });
}

function EditorToolbar({
  area,
  value,
  onChange,
  extra,
}: {
  area: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  extra?: ReactNode;
}) {
  const btn = (label: string, icon: ReactNode, run: () => void) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={run}
      className="flex h-8 w-8 items-center justify-center text-vellum-300 hover:bg-night-800 hover:text-vellum-50"
    >
      {icon}
    </button>
  );
  const w = (b: string, a = '', p = '') => wrapSelection(area.current, value, onChange, b, a, p);
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-night-700 bg-night-950/40 px-1">
      {btn('Gras', <Bold className="h-4 w-4" />, () => w('**', '**', 'texte'))}
      {btn('Italique', <Italic className="h-4 w-4" />, () => w('*', '*', 'texte'))}
      {btn('Intertitre', <Heading2 className="h-4 w-4" />, () => w('\n## ', '\n', 'Titre'))}
      {btn('Citation', <Quote className="h-4 w-4" />, () => w('\n> ', '\n', 'citation'))}
      {btn('Liste', <List className="h-4 w-4" />, () => w('\n- ', '\n', 'élément'))}
      {btn('Bouton de jet', <Dices className="h-4 w-4" />, () => w('[[', '|Jet]]', '1d20'))}
      {btn('Renvoi vers un personnage ou une page', <span className="font-display italic">@</span>, () =>
        w('@[', ']', 'Nom'),
      )}
      {extra}
    </div>
  );
}

// ======================= Editeur MJ =======================

function GMEditor({
  entry,
  onMention,
  knownNames,
}: {
  entry: WithId<JournalEntry>;
  onMention: (n: string) => void;
  knownNames: Set<string>;
}) {
  const { campaign, members } = useCampaignContext();
  const cid = campaign.id;
  const secret = useJournalSecret(cid, entry.id, true);
  const [draft, setDraft] = useState<GMEntryDraft | null>(null);
  const [state, setState] = useState<SaveState>('saved');
  const [mode, setMode] = useState<'write' | 'gm' | 'players'>('write');
  const [picker, setPicker] = useState<'cover' | 'inline' | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const loadedFor = useRef<string | null>(null);
  const pending = useRef<GMEntryDraft | null>(null);

  // Brouillon initialise une fois par entree (les mises a jour distantes n'ecrasent pas la saisie)
  useEffect(() => {
    if (secret.loading || loadedFor.current === entry.id) return;
    loadedFor.current = entry.id;
    setDraft({
      title: entry.title,
      kind: entry.kind,
      folder: entry.folder,
      imageUrl: entry.imageUrl,
      readers: entry.readers,
      source: secret.data?.source ?? entry.content,
      revealed: secret.data?.revealed ?? [],
    });
    setState('saved');
  }, [entry, secret.loading, secret.data]);

  // Les lecteurs changent aussi depuis « Montrer aux joueurs »
  useEffect(() => {
    setDraft((d) => (d && d.readers.join() !== entry.readers.join() ? { ...d, readers: entry.readers } : d));
  }, [entry.readers]);

  // Enregistrement automatique (1 s apres la derniere frappe)
  useEffect(() => {
    if (!draft || state !== 'dirty') return;
    pending.current = draft;
    const t = setTimeout(() => {
      setState('saving');
      saveGMEntry(cid, entry.id, draft)
        .then((source) => {
          if (pending.current === draft) {
            setState('saved');
            if (source !== draft.source) setDraft((d) => (d ? { ...d, source } : d));
          }
        })
        .catch((e) => {
          setState('error');
          toast.error(errorMessage(e));
        });
    }, 1000);
    return () => clearTimeout(t);
  }, [draft, state, cid, entry.id]);

  if (!draft) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  const patch = (p: Partial<GMEntryDraft>) => {
    setDraft({ ...draft, ...p });
    setState('dirty');
  };
  const sections = secretSections(draft.source);
  const players = members.filter((m) => m.role === 'player' || m.role === 'spectator');
  const audience = draft.readers.includes('*') ? 'all' : draft.readers.length ? 'some' : 'gm';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Titre" className="flex min-w-48 flex-1 flex-col gap-1.5">
          {(id) => (
            <Input
              id={id}
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
              maxLength={120}
            />
          )}
        </Field>
        <Field label="Type" className="flex w-40 flex-col gap-1.5">
          {(id) => (
            <Select
              id={id}
              value={draft.kind}
              onChange={(e) => patch({ kind: e.target.value as JournalKind })}
            >
              <option value="page">{JOURNAL_KIND_LABELS.page}</option>
              <option value="handout">{JOURNAL_KIND_LABELS.handout}</option>
            </Select>
          )}
        </Field>
        <Field label="Dossier" className="flex w-44 flex-col gap-1.5">
          {(id) => (
            <Input
              id={id}
              value={draft.folder}
              onChange={(e) => patch({ folder: e.target.value })}
              placeholder="Racine"
              maxLength={60}
            />
          )}
        </Field>
        <SaveIndicator state={state} />
      </div>

      {/* Visibilite */}
      <div className="flex flex-col gap-2">
        <span className="label-mono">Lecteurs</span>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['gm', 'MJ seulement', <Lock key="l" className="h-3.5 w-3.5" />],
              ['all', 'Toute la table', <Users key="u" className="h-3.5 w-3.5" />],
              ['some', 'Joueurs choisis', <Eye key="e" className="h-3.5 w-3.5" />],
            ] as const
          ).map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              onClick={() =>
                patch({
                  readers: k === 'gm' ? [] : k === 'all' ? ['*'] : players.slice(0, 1).map((p) => p.id),
                })
              }
              className={cn(
                'cut-sm flex items-center gap-1.5 px-3 py-1.5 text-[13px]',
                audience === k
                  ? 'bg-wax-500/15 text-vellum-50 shadow-[inset_0_0_0_1px_var(--color-wax-400)]'
                  : 'text-vellum-300 shadow-[inset_0_0_0_1px_var(--color-night-600)] hover:text-vellum-50',
              )}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
        {audience === 'some' && (
          <div className="flex flex-wrap gap-1.5">
            {players.map((p) => {
              const on = draft.readers.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    patch({
                      readers: on ? draft.readers.filter((r) => r !== p.id) : [...draft.readers, p.id],
                    })
                  }
                  className={cn(
                    'px-2.5 py-1 font-mono text-[11px]',
                    on ? 'bg-night-700 text-vellum-50' : 'text-vellum-400 hover:text-vellum-100',
                  )}
                  style={on ? { boxShadow: `inset 2px 0 0 ${p.color}` } : undefined}
                >
                  {p.displayName}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Illustration */}
      <div className="flex items-center gap-3">
        {draft.imageUrl ? (
          <img src={draft.imageUrl} alt="" className="engraved h-16 w-24 object-cover" />
        ) : (
          <div className="hatch flex h-16 w-24 items-center justify-center border border-dashed border-night-600 text-vellum-400">
            <ImagePlus className="h-5 w-5" />
          </div>
        )}
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setPicker('cover')}>
            {draft.imageUrl ? 'Changer l’illustration' : 'Ajouter une illustration'}
          </Button>
          {draft.imageUrl && (
            <Button size="sm" variant="ghost" onClick={() => patch({ imageUrl: null })}>
              Retirer
            </Button>
          )}
        </div>
      </div>

      {/* Texte */}
      <div className="panel flex flex-col [--cut:12px]">
        <div className="flex items-center border-b border-night-700">
          {(
            [
              ['write', 'Écrire'],
              ['gm', 'Aperçu MJ'],
              ['players', 'Vue joueurs'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={cn(
                'px-4 py-2.5 text-[13px]',
                mode === k
                  ? 'text-vellum-50 shadow-[inset_0_-2px_0_var(--color-wax-400)]'
                  : 'text-vellum-400 hover:text-vellum-100',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'write' ? (
          <>
            <EditorToolbar
              area={area}
              value={draft.source}
              onChange={(source) => patch({ source })}
              extra={
                <>
                  <button
                    type="button"
                    title="Insérer une image de la bibliothèque"
                    aria-label="Insérer une image"
                    onClick={() => setPicker('inline')}
                    className="flex h-8 w-8 items-center justify-center text-vellum-300 hover:bg-night-800 hover:text-vellum-50"
                  >
                    <ImagePlus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      wrapSelection(
                        area.current,
                        draft.source,
                        (source) => patch({ source }),
                        '\n:::secret Titre de la section\n',
                        '\n:::\n',
                        'Ce que les joueurs ne savent pas encore…',
                      )
                    }
                    className="ml-1 flex h-8 items-center gap-1.5 px-2 font-mono text-[11px] text-crimson-500 hover:bg-crimson-500/10"
                  >
                    <EyeOff className="h-3.5 w-3.5" /> Section secrète
                  </button>
                </>
              }
            />
            <Textarea
              ref={area}
              aria-label="Contenu"
              value={draft.source}
              onChange={(e) => patch({ source: e.target.value })}
              className="min-h-[22rem] font-mono text-[13px] shadow-none focus:shadow-none"
              placeholder={
                '# Titre\n\nTexte… **gras**, *italique*, [[1d20+3|Jet]], @[Nom d’un PNJ]\n\n:::secret Indice caché\nRévélable plus tard.\n:::'
              }
            />
          </>
        ) : (
          <div className="p-5">
            <RichText
              source={mode === 'gm' ? draft.source : publicSource(draft.source, draft.revealed)}
              revealed={draft.revealed}
              knownNames={knownNames}
              onMention={onMention}
            />
          </div>
        )}
      </div>

      {/* Sections secretes */}
      {sections.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="label-mono">Sections secrètes</span>
          <ul className="flex flex-col gap-1.5">
            {sections.map((s, i) => {
              const on = !!s.id && draft.revealed.includes(s.id);
              return (
                <li
                  key={s.id || `n${i}`}
                  className="flex items-center gap-3 border-l-2 bg-night-950/40 px-3 py-2"
                  style={{ borderColor: on ? 'var(--color-verdigris-400)' : 'var(--color-crimson-500)' }}
                >
                  <span className="min-w-0 flex-1 truncate text-sm">{s.title || 'Sans titre'}</span>
                  <Badge tone={on ? 'verdigris' : 'crimson'}>{on ? 'Révélée' : 'Cachée'}</Badge>
                  <Button
                    size="sm"
                    variant={on ? 'ghost' : 'outline'}
                    disabled={!s.id}
                    title={s.id ? undefined : 'Enregistrement en cours…'}
                    onClick={() =>
                      patch({
                        revealed: on ? draft.revealed.filter((r) => r !== s.id) : [...draft.revealed, s.id],
                      })
                    }
                  >
                    {on ? 'Cacher' : 'Révéler'}
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-vellum-400">
            Une section cachée n’est jamais envoyée aux joueurs : seule sa révélation la publie.
          </p>
        </div>
      )}

      <AssetPickerDialog
        cid={cid}
        open={picker !== null}
        onOpenChange={(o) => !o && setPicker(null)}
        kinds={['image']}
        onPick={(a) => {
          if (picker === 'cover') patch({ imageUrl: a.url });
          else
            wrapSelection(
              area.current,
              draft.source,
              (source) => patch({ source }),
              `\n![${a.name}](${a.url})\n`,
            );
        }}
      />
    </div>
  );
}

// ======================= Note de joueur =======================

function NoteEditor({
  entry,
  onMention,
  knownNames,
}: {
  entry: WithId<JournalEntry>;
  onMention: (n: string) => void;
  knownNames: Set<string>;
}) {
  const { campaign, me } = useCampaignContext();
  const [title, setTitle] = useState(entry.title);
  const [content, setContent] = useState(entry.content);
  const [state, setState] = useState<SaveState>('saved');
  const [preview, setPreview] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const shared = entry.readers.includes('*');

  useEffect(() => {
    setTitle(entry.title);
    setContent(entry.content);
    setState('saved');
    // biome-ignore lint/correctness/useExhaustiveDependencies: initialisation par entree
  }, [entry.id]);

  useEffect(() => {
    if (state !== 'dirty') return;
    const t = setTimeout(() => {
      setState('saving');
      saveNote(campaign.id, entry.id, {
        title: title.trim().slice(0, 120) || 'Note',
        content: content.slice(0, 60000),
      })
        .then(() => setState('saved'))
        .catch((e) => {
          setState('error');
          toast.error(errorMessage(e));
        });
    }, 900);
    return () => clearTimeout(t);
  }, [state, title, content, campaign.id, entry.id]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Titre" className="flex min-w-48 flex-1 flex-col gap-1.5">
          {(id) => (
            <Input
              id={id}
              value={title}
              maxLength={120}
              onChange={(e) => {
                setTitle(e.target.value);
                setState('dirty');
              }}
            />
          )}
        </Field>
        <SaveIndicator state={state} />
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={shared ? 'outline' : 'secondary'}
          icon={shared ? <Users className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          onClick={() =>
            saveNote(campaign.id, entry.id, { readers: shared ? [me.id] : ['*'] }).catch((e) =>
              toast.error(errorMessage(e)),
            )
          }
        >
          {shared ? 'Partagée avec le groupe' : 'Note personnelle'}
        </Button>
        <span className="text-xs text-vellum-400">
          {shared ? 'Toute la table la lit.' : 'Toi seul (et le MJ) la lisez.'}
        </span>
      </div>
      <div className="panel flex flex-col [--cut:12px]">
        <div className="flex items-center border-b border-night-700">
          {[false, true].map((p) => (
            <button
              key={String(p)}
              type="button"
              onClick={() => setPreview(p)}
              className={cn(
                'px-4 py-2.5 text-[13px]',
                preview === p
                  ? 'text-vellum-50 shadow-[inset_0_-2px_0_var(--color-wax-400)]'
                  : 'text-vellum-400 hover:text-vellum-100',
              )}
            >
              {p ? 'Aperçu' : 'Écrire'}
            </button>
          ))}
        </div>
        {preview ? (
          <div className="p-5">
            <RichText source={content} knownNames={knownNames} onMention={onMention} />
          </div>
        ) : (
          <>
            <EditorToolbar
              area={area}
              value={content}
              onChange={(v) => {
                setContent(v);
                setState('dirty');
              }}
            />
            <Textarea
              ref={area}
              aria-label="Contenu"
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setState('dirty');
              }}
              className="min-h-[18rem] font-mono text-[13px] shadow-none focus:shadow-none"
              placeholder="Indices, noms, cartes griffonnées…"
            />
          </>
        )}
      </div>
    </div>
  );
}

// ======================= Document =======================

export function JournalDocument({
  entry,
  knownNames,
  onMentionTarget,
  resolve,
  onDeleted,
  compact,
}: {
  entry: WithId<JournalEntry>;
  knownNames: Set<string>;
  resolve: (name: string) => MentionTarget | undefined;
  onMentionTarget: (t: MentionTarget) => void;
  onDeleted?: () => void;
  compact?: boolean;
}) {
  const { campaign, me, isGM } = useCampaignContext();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [showing, setShowing] = useState(false);
  const onRoll = useJournalRoll(entry.title);
  const isMine = entry.kind === 'note' && entry.ownerIds.includes(me.id);
  const canEdit = isGM || isMine;
  const onMention = (name: string) => {
    const t = resolve(name);
    if (t) onMentionTarget(t);
  };
  useEffect(() => setEditing(false), [entry.id]);

  const visibility = entry.readers.includes('*')
    ? 'Toute la table'
    : entry.readers.length
      ? `${entry.readers.length} lecteur${entry.readers.length > 1 ? 's' : ''}`
      : 'MJ seulement';

  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={entry.kind === 'handout' ? 'ochre' : entry.kind === 'note' ? 'lapis' : 'neutral'}>
            {JOURNAL_KIND_LABELS[entry.kind]}
          </Badge>
          {entry.folder && <span className="font-mono text-[11px] text-vellum-400">{entry.folder} /</span>}
          <span className="font-mono text-[11px] text-vellum-400">· {visibility}</span>
        </div>
        {!editing && (
          <h2 className={cn('leading-tight text-vellum-50', compact ? 'text-2xl' : 'text-4xl')}>
            {entry.title}
          </h2>
        )}
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button
              size="sm"
              variant={editing ? 'primary' : 'secondary'}
              onClick={() => setEditing((e) => !e)}
            >
              {editing ? 'Terminer' : 'Modifier'}
            </Button>
          )}
          {isGM && (
            <Button
              size="sm"
              variant="outline"
              loading={showing}
              icon={<MonitorUp className="h-3.5 w-3.5" />}
              onClick={async () => {
                setShowing(true);
                try {
                  await showToPlayers(campaign.id, entry);
                  toast.success('Affiché chez les joueurs et ajouté à leur journal.');
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setShowing(false);
                }
              }}
            >
              Montrer aux joueurs
            </Button>
          )}
          {canEdit && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setConfirm(true)}
              aria-label="Supprimer"
            >
              {compact ? null : 'Supprimer'}
            </Button>
          )}
        </div>
      </header>
      <div className="rule-double" />

      {editing && isGM ? (
        <GMEditor entry={entry} onMention={onMention} knownNames={knownNames} />
      ) : editing && isMine ? (
        <NoteEditor entry={entry} onMention={onMention} knownNames={knownNames} />
      ) : (
        <>
          {entry.imageUrl && (
            <figure className="panel p-1 [--cut:14px]">
              <img src={entry.imageUrl} alt="" className="max-h-[32rem] w-full object-contain" />
            </figure>
          )}
          {isGM ? (
            <GMReader entry={entry} onRoll={onRoll} onMention={onMention} knownNames={knownNames} />
          ) : (
            <RichText source={entry.content} onRoll={onRoll} onMention={onMention} knownNames={knownNames} />
          )}
        </>
      )}

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Supprimer « ${entry.title} » ?`}
        description={excerpt(entry.content, 120) || 'Le document sera supprimé pour toute la table.'}
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          try {
            await deleteEntry(campaign.id, entry.id, isGM);
            onDeleted?.();
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </article>
  );
}

/** Lecture MJ : source complete avec l'etat de revelation des sections. */
function GMReader({
  entry,
  onRoll,
  onMention,
  knownNames,
}: {
  entry: WithId<JournalEntry>;
  onRoll: (e: string, l: string) => void;
  onMention: (n: string) => void;
  knownNames: Set<string>;
}) {
  const { campaign } = useCampaignContext();
  const secret = useJournalSecret(campaign.id, entry.kind === 'note' ? null : entry.id, true);
  if (secret.loading) return <Spinner />;
  return (
    <RichText
      source={secret.data?.source ?? entry.content}
      revealed={secret.data?.revealed ?? []}
      onRoll={onRoll}
      onMention={onMention}
      knownNames={knownNames}
    />
  );
}
