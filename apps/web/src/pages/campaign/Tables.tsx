import {
  drawTable,
  formatRange,
  parseTableText,
  remainingCards,
  type TableDraw,
  tableRanges,
  validate,
  validateTable,
} from '@onlineboard/engine';
import type { DeckCard, DeckDoc, RollTableDoc, WithId } from '@onlineboard/shared';
import {
  Dices,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Shuffle,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { useCampaignContext } from '@/features/campaigns/hooks';
import {
  asRollTable,
  createDeck,
  type DeckInput,
  deleteDeck,
  deleteTable,
  resetDeck,
  reshuffleDiscard,
  saveTable,
  type TableInput,
  updateDeck,
} from '@/features/tools/api';
import { drawFromTable } from '@/features/tools/commands';
import { useCommandContext, useDecks, useTables } from '@/features/tools/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { EmptyState } from '@/ui/EmptyState';
import { Field, Input, Textarea } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

type Tab = 'tables' | 'decks';

const EMPTY_TABLE: TableInput = { name: '', formula: null, start: 1, rows: [], public: false, folder: '' };
const EMPTY_DECK: DeckInput = { name: '', cards: [], public: true, backUrl: null };

export function Tables() {
  const { campaign } = useCampaignContext();
  const cid = campaign.id;
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'decks' ? 'decks' : 'tables';
  const tables = useTables(cid, true);
  const decks = useDecks(cid);
  const sel = params.get('id');
  const select = (t: Tab, id: string | null) => {
    const p = new URLSearchParams();
    if (t === 'decks') p.set('tab', 'decks');
    if (id) p.set('id', id);
    setParams(p, { replace: true });
  };

  if (tables.loading || decks.loading) return <FullPageSpinner />;
  const tList = tables.data ?? [];
  const dList = decks.data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Hasard & destinée"
        title="Tables & paquets"
        description="Tables aléatoires pondérées ou par jet, imbriquées avec [[table:Nom]], et paquets de cartes à piocher. Les joueurs n’accèdent qu’à ce que tu rends public."
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => select(tab, 'new')}>
            {tab === 'tables' ? 'Nouvelle table' : 'Nouveau paquet'}
          </Button>
        }
      />
      <div className="mb-6 flex gap-6 border-b border-night-700">
        {(
          [
            ['tables', 'Tables aléatoires', <Table2 key="t" className="h-4 w-4" />, tList.length],
            ['decks', 'Paquets de cartes', <Layers key="d" className="h-4 w-4" />, dList.length],
          ] as const
        ).map(([k, label, icon, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => select(k, null)}
            className={cn(
              '-mb-px flex items-center gap-2 border-b-2 pb-3 text-sm transition-colors',
              tab === k
                ? 'border-wax-400 text-vellum-50'
                : 'border-transparent text-vellum-400 hover:text-vellum-100',
            )}
          >
            {icon}
            {label}
            <span className="font-mono text-[11px] text-vellum-400">{String(n).padStart(2, '0')}</span>
          </button>
        ))}
      </div>

      {tab === 'tables' ? (
        <Split
          list={tList.map((t) => ({
            id: t.id,
            name: t.name,
            meta: `${t.formula ?? 'pondérée'} · ${t.rows.length} lignes`,
            pub: t.public,
          }))}
          selected={sel}
          onSelect={(id) => select('tables', id)}
          empty={
            <EmptyState
              icon={<Table2 />}
              title="Aucune table"
              description="Rencontres, butins, noms, météo… Une ligne par résultat, avec un poids ou une plage."
              action={
                <Button
                  variant="primary"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => select('tables', 'new')}
                >
                  Créer une table
                </Button>
              }
            />
          }
        >
          {sel && (
            <TableEditor
              key={sel}
              cid={cid}
              id={sel === 'new' ? null : sel}
              initial={sel === 'new' ? EMPTY_TABLE : (tList.find((t) => t.id === sel) ?? null)}
              all={tList}
              onSaved={(id) => select('tables', id)}
              onDeleted={() => select('tables', null)}
            />
          )}
        </Split>
      ) : (
        <Split
          list={dList.map((d) => ({
            id: d.id,
            name: d.name,
            meta: `${remainingCards(d).length}/${d.cards.length} en pioche`,
            pub: d.public,
          }))}
          selected={sel}
          onSelect={(id) => select('decks', id)}
          empty={
            <EmptyState
              icon={<Layers />}
              title="Aucun paquet"
              description="Tarot, cartes d’initiative, rumeurs, inspirations… Les joueurs piochent dans leur main privée."
              action={
                <Button
                  variant="primary"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => select('decks', 'new')}
                >
                  Créer un paquet
                </Button>
              }
            />
          }
        >
          {sel && (
            <DeckEditor
              key={sel}
              cid={cid}
              id={sel === 'new' ? null : sel}
              current={dList.find((d) => d.id === sel) ?? null}
              onSaved={(id) => select('decks', id)}
              onDeleted={() => select('decks', null)}
            />
          )}
        </Split>
      )}
    </>
  );
}

function Split({
  list,
  selected,
  onSelect,
  empty,
  children,
}: {
  list: Array<{ id: string; name: string; meta: string; pub: boolean }>;
  selected: string | null;
  onSelect: (id: string) => void;
  empty: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!list.length && !selected) return <>{empty}</>;
  return (
    <div className="grid gap-6 xl:grid-cols-[18rem_1fr]">
      <ul className="flex flex-col self-start border-l border-night-700">
        {list.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onSelect(t.id)}
              className={cn(
                '-ml-px flex w-full items-center gap-2 border-l px-3 py-2.5 text-left transition-colors',
                selected === t.id
                  ? 'border-wax-400 bg-gradient-to-r from-wax-500/10 to-transparent text-vellum-50'
                  : 'border-transparent text-vellum-300 hover:border-vellum-400 hover:text-vellum-50',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{t.name}</span>
                <span className="block font-mono text-[10px] text-vellum-400">{t.meta}</span>
              </span>
              {t.pub ? (
                <Eye className="h-3.5 w-3.5 shrink-0 text-verdigris-400" aria-label="Public" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 shrink-0 text-vellum-400" aria-label="MJ seulement" />
              )}
            </button>
          </li>
        ))}
        {selected === 'new' && (
          <li className="-ml-px border-l border-wax-400 px-3 py-2.5 text-sm text-wax-300 italic">Nouveau…</li>
        )}
      </ul>
      <div className="min-w-0">
        {children ?? (
          <p className="hatch border border-dashed border-night-600 px-4 py-16 text-center text-sm text-vellum-400">
            Choisis un élément à gauche.
          </p>
        )}
      </div>
    </div>
  );
}

function PublicToggle({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-vellum-200">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-wax-500"
      />
      {label}
    </label>
  );
}

// ======================= Tables =======================

function TableEditor({
  cid,
  id,
  initial,
  all,
  onSaved,
  onDeleted,
}: {
  cid: string;
  id: string | null;
  initial: TableInput | WithId<RollTableDoc> | null;
  all: WithId<RollTableDoc>[];
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const { me } = useCampaignContext();
  const ctx = useCommandContext({ uid: me.id, name: me.displayName, color: me.color });
  const [t, setT] = useState<TableInput | null>(() =>
    initial
      ? {
          name: initial.name,
          formula: initial.formula,
          start: initial.start,
          rows: initial.rows,
          public: initial.public,
          folder: initial.folder,
        }
      : null,
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [preview, setPreview] = useState<TableDraw | null>(null);

  if (!t) return <p className="text-sm text-vellum-400">Table introuvable.</p>;
  const edit = (patch: Partial<TableInput>) => {
    setT({ ...t, ...patch });
    setDirty(true);
  };
  const editRow = (i: number, patch: Partial<TableInput['rows'][number]>) =>
    edit({ rows: t.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const issues = validateTable({ ...t, name: t.name || ' ' });
  const formulaError = t.formula && !validate(t.formula).ok;
  const ranges = t.formula ? tableRanges(t) : null;
  const total = t.rows.reduce((a, r) => a + Math.max(1, r.weight), 0);
  const others = all.filter((x) => x.id !== id).map((x) => asRollTable(x));

  const save = async () => {
    if (!t.name.trim()) return toast.error('Donne un nom à la table.');
    setBusy(true);
    try {
      const nid = await saveTable(cid, id, t);
      setDirty(false);
      toast.success('Table enregistrée.');
      if (!id) onSaved(nid);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel flex flex-col gap-5 p-5 [--cut:16px]">
      <div className="grid gap-4 md:grid-cols-[1fr_12rem]">
        <Field label="Nom de la table">
          {(fid) => (
            <Input
              id={fid}
              value={t.name}
              maxLength={80}
              placeholder="Rencontres des marais"
              onChange={(e) => edit({ name: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Tirage"
          hint={t.formula ? `Plages à partir de ${t.start}` : 'Vide : tirage pondéré'}
          error={formulaError ? 'Formule invalide' : null}
        >
          {(fid) => (
            <Input
              id={fid}
              value={t.formula ?? ''}
              placeholder="ex. 1d100"
              className="font-mono"
              onChange={(e) => edit({ formula: e.target.value || null })}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <PublicToggle
          value={t.public}
          onChange={(v) => edit({ public: v })}
          label="Visible et tirable par les joueurs"
        />
        {t.formula && (
          <div className="flex items-center gap-2 text-sm text-vellum-300">
            <span aria-hidden className="whitespace-nowrap">
              Première valeur
            </span>
            <Input
              type="number"
              value={t.start}
              onChange={(e) => edit({ start: Number(e.target.value) || 0 })}
              className="h-8 w-20"
              aria-label="Première valeur"
            />
          </div>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label-mono">Résultats</span>
          <span className="font-mono text-[10px] text-vellum-400">
            {t.rows.length} lignes ·{' '}
            {t.formula
              ? `plages ${ranges?.[0]?.min ?? '—'}–${ranges?.at(-1)?.max ?? '—'}`
              : `poids total ${total}`}
          </span>
        </div>
        <ol className="flex flex-col">
          {t.rows.map((r, i) => (
            <li
              key={r.id}
              className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 border-t border-night-800 py-1.5"
            >
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={1}
                  value={r.weight}
                  onChange={(e) => editRow(i, { weight: Math.max(1, Number(e.target.value) || 1) })}
                  className="h-8 px-2 text-center font-mono text-xs"
                  aria-label={`Poids de la ligne ${i + 1}`}
                  title={t.formula ? 'Largeur de la plage' : 'Poids'}
                />
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <span className="w-14 shrink-0 text-right font-mono text-[11px] text-ochre-400">
                  {ranges
                    ? formatRange(ranges[i]!)
                    : `${Math.round((Math.max(1, r.weight) / total) * 100)} %`}
                </span>
                <Input
                  value={r.text}
                  maxLength={1000}
                  onChange={(e) => editRow(i, { text: e.target.value })}
                  className="h-8 text-sm"
                  aria-label={`Résultat ${i + 1}`}
                  placeholder="2d6 gobelins, ou [[table:Butin]]"
                />
              </div>
              <button
                type="button"
                onClick={() => edit({ rows: t.rows.filter((_, j) => j !== i) })}
                className="p-1.5 text-vellum-400 hover:text-crimson-500"
                aria-label={`Supprimer la ligne ${i + 1}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => edit({ rows: [...t.rows, { id: nanoid(8), weight: 1, text: '' }] })}
          >
            Ligne
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Upload className="h-3.5 w-3.5" />}
            onClick={() => setImporting(true)}
          >
            Importer du texte
          </Button>
        </div>
      </div>

      {issues.length > 0 && t.rows.length > 0 && (
        <ul className="text-xs text-ochre-400">
          {issues.map((x) => (
            <li key={x.message}>⚠ {x.message}</li>
          ))}
        </ul>
      )}

      {preview && (
        <div className="hatch border border-dashed border-lapis-400/50 px-4 py-3">
          <p className="label-mono text-[10px] text-lapis-400">
            Aperçu {preview.total !== null && `· ${preview.total}`}
          </p>
          <p className="mt-1 font-display text-lg text-vellum-50">{preview.text}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-night-700 pt-4">
        <Button
          variant="primary"
          icon={<Save className="h-4 w-4" />}
          loading={busy}
          disabled={!dirty && !!id}
          onClick={save}
        >
          Enregistrer
        </Button>
        <Button
          icon={<Dices className="h-4 w-4" />}
          disabled={!t.rows.length || !!formulaError}
          onClick={() => setPreview(drawTable({ ...t }, [...others, { ...t }]))}
        >
          Tirage d’essai
        </Button>
        {id && (
          <Button
            variant="ghost"
            icon={<Table2 className="h-4 w-4" />}
            disabled={dirty}
            onClick={() =>
              drawFromTable(ctx, t.name)
                .then(() => toast.success('Tirage publié dans le chat.'))
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Tirer dans le chat
          </Button>
        )}
        {dirty && (
          <span className="font-mono text-[10px] text-ochre-400">Modifications non enregistrées</span>
        )}
        {id && (
          <Button
            variant="danger"
            className="ml-auto"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => setConfirmDel(true)}
          >
            Supprimer
          </Button>
        )}
      </div>

      <ImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onImport={(rows) => edit({ rows: [...t.rows, ...rows].slice(0, 500) })}
      />
      <ConfirmDialog
        open={confirmDel}
        onOpenChange={setConfirmDel}
        title={`Supprimer « ${t.name} » ?`}
        description="Les tirages déjà publiés restent dans le chat. Les tables qui y renvoient afficheront « introuvable »."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          if (id) await deleteTable(cid, id);
          onDeleted();
        }}
      />
    </div>
  );
}

function ImportDialog({
  open,
  onClose,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  onImport: (rows: TableInput['rows']) => void;
}) {
  const [src, setSrc] = useState('');
  const rows = useMemo(() => parseTableText(src, () => nanoid(8)), [src]);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Importer des résultats"
      description="Une ligne par résultat. « 01-15 Rien », « 3 | Gobelins » (poids 3) ou simplement « Un ours »."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant="primary"
            disabled={!rows.length}
            onClick={() => {
              onImport(rows);
              setSrc('');
              onClose();
            }}
          >
            Ajouter {rows.length || ''} lignes
          </Button>
        </>
      }
    >
      <Textarea
        value={src}
        onChange={(e) => setSrc(e.target.value)}
        rows={10}
        className="font-mono text-xs"
        aria-label="Texte à importer"
        placeholder={'01-40 Rien à signaler\n41-70 Une patrouille\n71-100 [[table:Créatures]]'}
      />
    </Dialog>
  );
}

// ======================= Paquets =======================

function DeckEditor({
  cid,
  id,
  current,
  onSaved,
  onDeleted,
}: {
  cid: string;
  id: string | null;
  current: WithId<DeckDoc> | null;
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const [d, setD] = useState<DeckInput>(() =>
    current
      ? { name: current.name, cards: current.cards, public: current.public, backUrl: current.backUrl }
      : EMPTY_DECK,
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<{ card: number | 'back' | 'new' } | null>(null);
  const [confirm, setConfirm] = useState<'delete' | 'reset' | null>(null);

  // Synchronise avec le serveur tant que rien n'est modifie localement
  useEffect(() => {
    if (current && !dirty)
      setD({ name: current.name, cards: current.cards, public: current.public, backUrl: current.backUrl });
  }, [current, dirty]);

  if (id && !current) return <p className="text-sm text-vellum-400">Paquet introuvable.</p>;
  const edit = (patch: Partial<DeckInput>) => {
    setD({ ...d, ...patch });
    setDirty(true);
  };
  const editCard = (i: number, patch: Partial<DeckCard>) =>
    edit({ cards: d.cards.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const newCard = (imageUrl: string | null = null, name = ''): DeckCard => ({
    id: nanoid(8),
    name: name || `Carte ${d.cards.length + 1}`,
    text: '',
    imageUrl,
  });

  const save = async () => {
    if (!d.name.trim()) return toast.error('Donne un nom au paquet.');
    setBusy(true);
    try {
      if (id && current) await updateDeck(cid, id, current, d);
      else onSaved(await createDeck(cid, d));
      setDirty(false);
      toast.success('Paquet enregistré.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const inDeck = current ? remainingCards(current).length : d.cards.length;
  const inDiscard = current?.discard.length ?? 0;
  const inHands = current ? current.drawn.length - inDiscard : 0;

  return (
    <div className="panel flex flex-col gap-5 p-5 [--cut:16px]">
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <Field label="Nom du paquet">
          {(fid) => (
            <Input
              id={fid}
              value={d.name}
              maxLength={80}
              placeholder="Tarot des brumes"
              onChange={(e) => edit({ name: e.target.value })}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <span className="label-mono">Dos des cartes</span>
          <button
            type="button"
            onClick={() => setPicking({ card: 'back' })}
            className="cut-sm flex h-10 items-center gap-2 bg-night-800 px-3 text-xs text-vellum-300 hover:bg-night-700"
          >
            {d.backUrl ? (
              <img src={d.backUrl} alt="" className="h-7 w-5 object-cover" />
            ) : (
              <ImagePlus className="h-4 w-4" />
            )}
            {d.backUrl ? 'Changer' : 'Choisir'}
          </button>
        </div>
      </div>
      <PublicToggle
        value={d.public}
        onChange={(v) => edit({ public: v })}
        label="Les joueurs piochent eux-mêmes"
      />

      {current && (
        <div className="grid grid-cols-3 gap-px bg-night-700">
          {(
            [
              ['Pioche', inDeck, 'text-vellum-50'],
              ['En main', inHands, 'text-lapis-400'],
              ['Défausse', inDiscard, 'text-vellum-400'],
            ] as const
          ).map(([l, n, c]) => (
            <div key={l} className="bg-night-900 px-4 py-3">
              <p className="label-mono text-[10px]">{l}</p>
              <p className={cn('font-display text-3xl tabular-nums', c)}>{n}</p>
            </div>
          ))}
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label-mono">Cartes ({d.cards.length})</span>
        </div>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          {d.cards.map((c, i) => {
            const out = current?.drawn.includes(c.id);
            return (
              <li
                key={c.id}
                className={cn('panel flex flex-col gap-1.5 p-2 [--cut:10px]', out && 'opacity-60')}
              >
                <button
                  type="button"
                  onClick={() => setPicking({ card: i })}
                  className="flex aspect-[5/7] items-center justify-center overflow-hidden bg-night-950/60 text-vellum-400 hover:text-wax-300"
                  aria-label={`Image de ${c.name}`}
                >
                  {c.imageUrl ? (
                    <img src={c.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-5 w-5" />
                  )}
                </button>
                <Input
                  value={c.name}
                  maxLength={80}
                  onChange={(e) => editCard(i, { name: e.target.value })}
                  className="h-8 px-2 text-xs"
                  aria-label={`Nom de la carte ${i + 1}`}
                />
                <Textarea
                  value={c.text}
                  maxLength={1000}
                  rows={2}
                  onChange={(e) => editCard(i, { text: e.target.value })}
                  className="min-h-0 px-2 py-1 text-[11px]"
                  aria-label={`Texte de la carte ${i + 1}`}
                  placeholder="Effet, citation…"
                />
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] text-vellum-400">
                    {out ? (current?.discard.includes(c.id) ? 'défaussée' : 'en main') : 'pioche'}
                  </span>
                  <button
                    type="button"
                    onClick={() => edit({ cards: d.cards.filter((_, j) => j !== i) })}
                    className="p-1 text-vellum-400 hover:text-crimson-500"
                    aria-label={`Supprimer la carte ${c.name}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </li>
            );
          })}
          <li className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => edit({ cards: [...d.cards, newCard()] })}
              disabled={d.cards.length >= 300}
              className="hatch flex aspect-[5/7] flex-col items-center justify-center gap-2 border border-dashed border-night-600 text-xs text-vellum-400 hover:border-wax-400 hover:text-wax-300"
            >
              <Plus className="h-5 w-5" />
              Ajouter une carte
            </button>
            <button
              type="button"
              onClick={() => setPicking({ card: 'new' })}
              className="text-xs text-vellum-400 underline-offset-4 hover:text-wax-300 hover:underline"
            >
              … depuis une image
            </button>
          </li>
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-night-700 pt-4">
        <Button
          variant="primary"
          icon={<Save className="h-4 w-4" />}
          loading={busy}
          disabled={!dirty && !!id}
          onClick={save}
        >
          Enregistrer
        </Button>
        {current && id && (
          <>
            <Button
              icon={<Shuffle className="h-4 w-4" />}
              disabled={!inDiscard}
              onClick={() =>
                reshuffleDiscard(cid, id, current)
                  .then(() => toast.success('Défausse remélangée dans la pioche.'))
                  .catch((e) => toast.error(errorMessage(e)))
              }
            >
              Remélanger la défausse
            </Button>
            <Button
              variant="ghost"
              icon={<RotateCcw className="h-4 w-4" />}
              onClick={() => setConfirm('reset')}
            >
              Tout récupérer
            </Button>
          </>
        )}
        {dirty && (
          <span className="font-mono text-[10px] text-ochre-400">Modifications non enregistrées</span>
        )}
        {id && (
          <Button
            variant="danger"
            className="ml-auto"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => setConfirm('delete')}
          >
            Supprimer
          </Button>
        )}
      </div>

      <AssetPickerDialog
        cid={cid}
        open={!!picking}
        onOpenChange={(o) => !o && setPicking(null)}
        kinds={['image']}
        title="Image de carte"
        onPick={(a) => {
          if (!picking) return;
          if (picking.card === 'back') edit({ backUrl: a.url });
          else if (picking.card === 'new')
            edit({ cards: [...d.cards, newCard(a.url, a.name.replace(/\.[^.]+$/, ''))] });
          else editCard(picking.card, { imageUrl: a.url });
          setPicking(null);
        }}
      />
      <ConfirmDialog
        open={confirm === 'reset'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Récupérer toutes les cartes ?"
        description="Les mains des joueurs et la défausse sont vidées : toutes les cartes reviennent dans la pioche."
        confirmLabel="Tout récupérer"
        onConfirm={async () => {
          if (id) await resetDeck(cid, id);
          toast.success('Toutes les cartes sont revenues dans la pioche.');
        }}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Supprimer « ${d.name} » ?`}
        description="Le paquet et les mains des joueurs sont supprimés."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          if (id) await deleteDeck(cid, id);
          onDeleted();
        }}
      />
    </div>
  );
}
