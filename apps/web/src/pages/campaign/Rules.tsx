import {
  type CharacterData,
  initialData,
  type RuleSystem,
  systemFromTemplate,
  type TemplateId,
  validateSystem,
} from '@onlineboard/engine';
import { SYSTEM_TEMPLATES, type SystemTemplate } from '@onlineboard/shared';
import { AlertTriangle, RotateCcw, Save, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { TemplatePicker } from '@/features/campaigns/CreateCampaignDialog';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { CharacterSheet } from '@/features/characters/CharacterSheet';
import { saveSystem } from '@/features/rules/api';
import { CreationEditor, RollsEditor } from '@/features/rules/CreationEditor';
import { FieldsEditor } from '@/features/rules/FieldsEditor';
import { useSystem } from '@/features/rules/hooks';
import { LayoutEditor } from '@/features/rules/LayoutEditor';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

type Tab = 'fields' | 'layout' | 'creation' | 'rolls' | 'preview';
const TABS: Array<[Tab, string]> = [
  ['fields', 'Champs & formules'],
  ['layout', 'Mise en page'],
  ['creation', 'Création'],
  ['rolls', 'Jets & jauge'],
  ['preview', 'Aperçu'],
];

function InitSystem({ cid, initial }: { cid: string; initial: SystemTemplate }) {
  const [template, setTemplate] = useState<SystemTemplate>(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="panel panel-ornate flex flex-col gap-5 p-7 [--cut:22px]">
      <div>
        <p className="label-mono text-wax-400">Point de départ</p>
        <h3 className="mt-2 text-3xl text-vellum-50">Choisis un modèle de système</h3>
        <p className="mt-2 max-w-2xl text-sm text-vellum-400">
          Tout restera modifiable : caractéristiques, formules, fiche, création de personnage. « Vierge » pour
          partir de zéro.
        </p>
      </div>
      <TemplatePicker value={template} onChange={setTemplate} />
      <Button
        variant="primary"
        className="w-fit"
        loading={busy}
        icon={<Sparkles className="h-4 w-4" />}
        onClick={async () => {
          setBusy(true);
          try {
            await saveSystem(cid, systemFromTemplate(template as TemplateId));
            toast.success(`Système « ${SYSTEM_TEMPLATES[template].label} » prêt.`);
          } catch (e) {
            toast.error(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Créer le système de règles
      </Button>
    </div>
  );
}

function Editor({ cid, saved }: { cid: string; saved: RuleSystem }) {
  const [draft, setDraft] = useState<RuleSystem>(saved);
  const [tab, setTab] = useState<Tab>('fields');
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [sample, setSample] = useState<CharacterData>(() => initialData(saved));
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const issues = useMemo(() => validateSystem(draft), [draft]);
  const issuesByPath = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const i of issues) m.set(i.path, [...(m.get(i.path) ?? []), i.message]);
    return m;
  }, [issues]);

  // Avertit avant de quitter avec des modifications non enregistrees
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [dirty]);

  const mutate = (fn: (s: RuleSystem) => void) =>
    setDraft((d) => {
      const next = structuredClone(d);
      fn(next);
      return next;
    });

  async function save() {
    if (issues.length) {
      toast.error('Corrige les problèmes signalés avant d’enregistrer.');
      return;
    }
    setBusy(true);
    try {
      await saveSystem(cid, draft);
      toast.success('Système de règles enregistré.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-x-5 gap-y-2 border-b border-night-700">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                '-mb-px border-b-2 pb-2.5 text-sm transition-colors',
                tab === k
                  ? 'border-wax-400 text-vellum-50'
                  : 'border-transparent text-vellum-400 hover:text-vellum-100',
              )}
            >
              {label}
            </button>
          ))}
        </nav>
        <Button
          variant="ghost"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => setResetting(true)}
        >
          Repartir d’un modèle
        </Button>
      </div>

      {issues.length > 0 && (
        <div className="hatch flex flex-col gap-1 border border-crimson-500/40 px-4 py-3">
          <p className="flex items-center gap-2 text-sm text-crimson-500">
            <AlertTriangle className="h-4 w-4" /> {issues.length} problème{issues.length > 1 ? 's' : ''} à
            corriger
          </p>
          <ul className="ml-6 list-disc text-xs text-vellum-300">
            {issues.slice(0, 6).map((i, n) => (
              <li key={n}>{i.message}</li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'fields' && <FieldsEditor system={draft} mutate={mutate} issuesByPath={issuesByPath} />}
      {tab === 'layout' && <LayoutEditor system={draft} mutate={mutate} />}
      {tab === 'creation' && <CreationEditor system={draft} mutate={mutate} />}
      {tab === 'rolls' && <RollsEditor system={draft} mutate={mutate} />}
      {tab === 'preview' && (
        <div className="panel panel-ornate p-7 [--cut:22px]">
          <p className="label-mono mb-5 text-wax-400">Aperçu — fiche d’essai (non enregistrée)</p>
          <CharacterSheet
            system={draft}
            name="Personnage d’essai"
            subtitle="Modifie les valeurs pour tester tes formules"
            data={sample}
            isGM
            canEdit={() => true}
            onChange={(id, v) => setSample((d) => ({ ...d, [id]: v as CharacterData[string] }))}
            onRoll={(req) => toast.message(`${req.label} : ${req.expression}`)}
          />
        </div>
      )}

      {/* Barre d'enregistrement */}
      <div
        className={cn(
          'sticky bottom-4 z-20 flex items-center justify-between gap-3 border px-4 py-3 backdrop-blur transition-all',
          dirty ? 'border-wax-500/60 bg-night-900/95' : 'border-night-700 bg-night-900/70',
        )}
      >
        <p className="text-sm text-vellum-300">
          {dirty ? 'Modifications non enregistrées.' : 'Tout est enregistré.'}
          <span className="ml-2 text-xs text-vellum-400">
            Les fiches existantes gardent leurs valeurs ; les formules sont recalculées.
          </span>
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(saved)}>
            Annuler
          </Button>
          <Button
            variant="primary"
            disabled={!dirty}
            loading={busy}
            icon={<Save className="h-4 w-4" />}
            onClick={save}
          >
            Enregistrer
          </Button>
        </div>
      </div>

      <ResetDialog
        open={resetting}
        onOpenChange={setResetting}
        onPick={(t) => {
          setDraft(systemFromTemplate(t));
          setSample(initialData(systemFromTemplate(t)));
          toast.message('Modèle chargé dans le brouillon. Enregistre pour l’appliquer.');
        }}
      />
    </div>
  );
}

function ResetDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (t: TemplateId) => void;
}) {
  const [template, setTemplate] = useState<SystemTemplate>('d20');
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Repartir d’un modèle ?"
      description="Le brouillon actuel sera remplacé (rien n’est perdu tant que tu n’enregistres pas)."
      confirmLabel="Charger le modèle"
      onConfirm={() => onPick(template as TemplateId)}
    >
      <TemplatePicker value={template} onChange={setTemplate} />
    </ConfirmDialog>
  );
}

export function Rules() {
  const { campaign } = useCampaignContext();
  const { data, loading } = useSystem(campaign.id);
  return (
    <>
      <PageHeader
        eyebrow="Code des lois du monde"
        title="Règles du jeu"
        description="Définis les caractéristiques, les formules, la fiche et la création de personnage. Les joueurs suivront ces règles."
      />
      {loading ? (
        <FullPageSpinner />
      ) : data ? (
        <Editor key={campaign.id} cid={campaign.id} saved={data} />
      ) : (
        <InitSystem cid={campaign.id} initial={campaign.system.template} />
      )}
    </>
  );
}
