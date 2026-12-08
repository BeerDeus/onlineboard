import {
  type AbilityMethod,
  type CharacterData,
  type CreationStep,
  type FieldDef,
  initialData,
  pointBuySpent,
  pointCost,
  type RuleSystem,
  refillResources,
  roll,
  validateCharacter,
} from '@onlineboard/engine';
import { Check, ChevronLeft, ChevronRight, Dices, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { createActor } from '@/features/characters/api';
import { CharacterSheet } from '@/features/characters/CharacterSheet';
import { PortraitPicker } from '@/features/characters/PortraitPicker';
import { useSystem } from '@/features/rules/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Input, Select } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

type WizardStep =
  | { kind: 'identity' }
  | { kind: 'fields'; step: CreationStep }
  | { kind: 'abilities'; title: string; description: string }
  | { kind: 'review' };

const METHOD_LABELS: Record<AbilityMethod, string> = {
  pointbuy: 'Achat de points',
  roll: 'Tirage aux dés',
  manual: 'Saisie libre',
};

function buildSteps(system: RuleSystem): WizardStep[] {
  const steps: WizardStep[] = [{ kind: 'identity' }];
  const ab = system.creation.abilities;
  let abilitiesPlaced = false;
  for (const st of system.creation.steps) {
    if (st.fieldIds.length === 0 && ab && !abilitiesPlaced) {
      steps.push({ kind: 'abilities', title: st.title, description: st.description });
      abilitiesPlaced = true;
    } else if (st.fieldIds.length) {
      steps.push({ kind: 'fields', step: st });
    }
  }
  if (ab && !abilitiesPlaced)
    steps.splice(1, 0, { kind: 'abilities', title: 'Caractéristiques', description: '' });
  steps.push({ kind: 'review' });
  return steps;
}

const stepTitle = (s: WizardStep) =>
  s.kind === 'identity'
    ? 'Identité'
    : s.kind === 'fields'
      ? s.step.title
      : s.kind === 'abilities'
        ? s.title
        : 'Récapitulatif';

/** Edition d'un champ pendant la creation (tout est modifiable a ce stade). */
function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const label = <span className="label-mono text-[10px]">{field.label}</span>;
  switch (field.type) {
    case 'number':
      return (
        <div className="flex flex-col gap-1.5">
          {label}
          <Input
            aria-label={field.label}
            type="number"
            value={Number(value ?? field.default)}
            min={field.min ?? undefined}
            max={field.max ?? undefined}
            onChange={(e) => onChange(Number(e.target.value) || 0)}
          />
        </div>
      );
    case 'text':
      return (
        <div className="flex flex-col gap-1.5">
          {label}
          <Input
            aria-label={field.label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      );
    case 'boolean':
      return (
        <label className="flex items-center gap-2 text-sm text-vellum-100">
          <input
            type="checkbox"
            className="accent-wax-500"
            checked={!!value}
            onChange={(e) => onChange(e.target.checked)}
          />
          {field.label}
        </label>
      );
    case 'select':
      return (
        <div className="flex flex-col gap-1.5">
          {label}
          <div className="grid gap-1.5 sm:grid-cols-3">
            {field.options.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => onChange(o.value)}
                className={cn(
                  'border px-3 py-2.5 text-left text-sm transition-colors',
                  value === o.value
                    ? 'border-wax-400 bg-wax-500/10 text-vellum-50'
                    : 'border-night-700 text-vellum-300 hover:border-vellum-400',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      );
    default:
      return null;
  }
}

export function CharacterWizard() {
  const { campaign, me, isGM, members } = useCampaignContext();
  const cid = campaign.id;
  const system = useSystem(cid);
  if (system.loading) return <FullPageSpinner />;
  const sys = system.data;
  if (!sys || (!isGM && (!sys.creation.enabled || me.role !== 'player'))) {
    return (
      <EmptyState
        icon={<Dices />}
        title="Création indisponible"
        description="Le MJ n’a pas encore ouvert la création de personnage."
        action={
          <Link to={`/app/c/${cid}/characters`}>
            <Button>Retour</Button>
          </Link>
        }
      />
    );
  }
  return (
    <Wizard
      system={sys}
      cid={cid}
      uid={me.id}
      isGM={isGM}
      players={members.filter((m) => m.role === 'player')}
    />
  );
}

function Wizard({
  system,
  cid,
  uid,
  isGM,
  players,
}: {
  system: RuleSystem;
  cid: string;
  uid: string;
  isGM: boolean;
  players: Array<{ id: string; displayName: string }>;
}) {
  const navigate = useNavigate();
  const steps = useMemo(() => buildSteps(system), [system]);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [portrait, setPortrait] = useState<string | null>(null);
  const [owner, setOwner] = useState<string>(isGM ? '' : uid);
  const ab = system.creation.abilities;
  const [data, setData] = useState<CharacterData>(() => {
    const d = initialData(system);
    // Achat de points : on part du minimum
    if (ab?.methods[0] === 'pointbuy') for (const id of ab.fieldIds) d[id] = ab.pointBuy.min;
    return d;
  });
  const [method, setMethod] = useState<AbilityMethod>(ab?.methods[0] ?? 'manual');
  const [rolled, setRolled] = useState<number[] | null>(null);
  const [assigned, setAssigned] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const fieldById = useMemo(() => new Map(system.fields.map((f) => [f.id, f])), [system.fields]);
  const set = (id: string, v: unknown) => setData((d) => ({ ...d, [id]: v as CharacterData[string] }));
  const step = steps[index]!;

  // Point-buy : on part du minimum
  const chooseMethod = (m: AbilityMethod) => {
    setMethod(m);
    if (!ab) return;
    setRolled(null);
    setAssigned({});
    setData((d) => {
      const next = { ...d };
      for (const id of ab.fieldIds) {
        const f = fieldById.get(id);
        next[id] = m === 'pointbuy' ? ab.pointBuy.min : f?.type === 'number' ? f.default : 0;
      }
      return next;
    });
  };

  const issues = useMemo(
    () => validateCharacter(system, name, data, { creation: ab ? { method } : null }),
    [system, name, data, ab, method],
  );
  const spent = ab ? pointBuySpent(ab, data, system.fields) : null;

  const stepIssues = (() => {
    if (step.kind === 'identity') return name.trim() ? [] : ['Donne un nom à ton personnage.'];
    if (step.kind === 'abilities' && ab) {
      if (method === 'pointbuy' && (spent === null || spent > ab.pointBuy.budget))
        return ['Respecte le budget de points.'];
      if (method === 'roll' && (!rolled || Object.keys(assigned).length < ab.fieldIds.length))
        return ['Lance les dés et attribue chaque résultat.'];
    }
    if (step.kind === 'review') return issues.map((i) => i.message);
    return [];
  })();

  async function create() {
    setBusy(true);
    try {
      const id = await createActor(cid, uid, {
        name,
        kind: 'pc',
        ownerIds: owner ? [owner] : [],
        shared: true,
        portraitUrl: portrait,
        // Ressources pleines d'apres les caracteristiques finales
        data: refillResources(system, data),
      });
      toast.success(`${name} est prêt·e pour l’aventure !`);
      navigate(`/app/c/${cid}/characters/${id}`, { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Naissance d’un héros" title="Créer un personnage" />

      {/* Progression */}
      <ol className="flex flex-wrap items-center gap-2">
        {steps.map((s, i) => (
          <li key={i} className="flex items-center gap-2">
            <button
              type="button"
              disabled={i > index}
              onClick={() => setIndex(i)}
              className={cn(
                'flex items-center gap-2 px-2 py-1 text-sm',
                i === index ? 'text-vellum-50' : i < index ? 'text-verdigris-400' : 'text-vellum-400',
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center font-mono text-[11px] [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]',
                  i === index
                    ? 'bg-wax-600 text-vellum-50'
                    : i < index
                      ? 'bg-verdigris-500 text-night-950'
                      : 'bg-night-700',
                )}
              >
                {i < index ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              {stepTitle(s)}
            </button>
            {i < steps.length - 1 && <span className="h-px w-6 bg-night-600" />}
          </li>
        ))}
      </ol>

      <div className="panel panel-ornate p-6 sm:p-8 [--cut:24px]">
        {step.kind === 'identity' && (
          <div className="flex max-w-2xl flex-col gap-6">
            <div className="flex flex-col gap-1.5">
              <span className="label-mono text-[10px]">Nom du personnage</span>
              <Input
                aria-label="Nom du personnage"
                value={name}
                maxLength={80}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                placeholder="Ayla Brisevent"
                className="text-lg"
              />
            </div>
            <PortraitPicker
              cid={cid}
              uid={uid}
              isGM={isGM}
              name={name}
              value={portrait}
              onChange={setPortrait}
            />
            {isGM && (
              <div className="flex flex-col gap-1.5">
                <span className="label-mono text-[10px]">Joueur</span>
                <Select aria-label="Joueur" value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value="">Aucun (à attribuer plus tard)</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        )}

        {step.kind === 'fields' && (
          <div className="flex flex-col gap-5">
            {step.step.description && <p className="max-w-2xl text-vellum-300">{step.step.description}</p>}
            <div className="grid gap-5 md:grid-cols-2">
              {step.step.fieldIds.map((id) => {
                const f = fieldById.get(id);
                if (!f) return null;
                if (f.type === 'list' || f.type === 'longtext') {
                  return (
                    <div key={id} className="md:col-span-2">
                      <CharacterSheet
                        system={{
                          ...system,
                          rolls: [],
                          layout: {
                            tabs: [
                              {
                                id: 't',
                                title: '',
                                sections: [{ id: 's', title: '', columns: 1, fieldIds: [id] }],
                              },
                            ],
                          },
                        }}
                        name=""
                        data={data}
                        isGM
                        canEdit={() => true}
                        onChange={set}
                        compact
                        headerExtra={null}
                      />
                    </div>
                  );
                }
                return <FieldInput key={id} field={f} value={data[id]} onChange={(v) => set(id, v)} />;
              })}
            </div>
          </div>
        )}

        {step.kind === 'abilities' && ab && (
          <div className="flex flex-col gap-6">
            {step.description && <p className="max-w-2xl text-vellum-300">{step.description}</p>}
            {ab.methods.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {ab.methods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => chooseMethod(m)}
                    className={cn(
                      'px-3 py-2 text-sm',
                      method === m
                        ? 'bg-wax-600 text-vellum-50'
                        : 'bg-night-800 text-vellum-300 hover:text-vellum-50',
                    )}
                  >
                    {METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
            )}

            {method === 'pointbuy' && (
              <p
                className={cn(
                  'font-mono text-sm',
                  spent !== null && spent > ab.pointBuy.budget ? 'text-crimson-500' : 'text-vellum-200',
                )}
              >
                Points dépensés : {spent ?? '—'} / {ab.pointBuy.budget}
                <span className="ml-3 text-vellum-400">
                  (valeurs de {ab.pointBuy.min} à {ab.pointBuy.max})
                </span>
              </p>
            )}

            {method === 'roll' && (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  icon={<Dices className="h-4 w-4" />}
                  onClick={() => {
                    setRolled(ab.fieldIds.map(() => roll(ab.rollExpression).total));
                    setAssigned({});
                  }}
                >
                  {rolled ? 'Relancer' : `Lancer ${ab.fieldIds.length} × ${ab.rollExpression}`}
                </Button>
                {rolled && (
                  <div className="flex gap-1.5">
                    {rolled.map((v, i) => {
                      const used = Object.values(assigned).includes(i);
                      return (
                        <span
                          key={i}
                          className={cn(
                            'cut-sm px-2.5 py-1 font-display text-xl',
                            used
                              ? 'bg-night-800 text-vellum-400 line-through'
                              : 'bg-night-700 text-vellum-50',
                          )}
                        >
                          {v}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ab.fieldIds.map((id) => {
                const f = fieldById.get(id);
                if (f?.type !== 'number') return null;
                const v = Number(data[id] ?? f.default);
                const cost = method === 'pointbuy' ? pointCost(ab.pointBuy, v) : null;
                return (
                  <div key={id} className="panel flex items-center gap-3 px-4 py-3 [--cut:12px]">
                    <div className="min-w-0 flex-1">
                      <p className="label-mono text-[10px]">{f.label}</p>
                      {method === 'pointbuy' && (
                        <p className="font-mono text-[10px] text-vellum-400">coût {cost ?? '—'}</p>
                      )}
                    </div>
                    {method === 'pointbuy' && (
                      <>
                        <button
                          type="button"
                          disabled={v <= ab.pointBuy.min}
                          onClick={() => set(id, v - 1)}
                          className="p-1 text-vellum-300 hover:text-vellum-50 disabled:opacity-30"
                          aria-label={`Baisser ${f.label}`}
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-10 text-center font-display text-3xl text-vellum-50">{v}</span>
                        <button
                          type="button"
                          disabled={v >= ab.pointBuy.max}
                          onClick={() => set(id, v + 1)}
                          className="p-1 text-vellum-300 hover:text-vellum-50 disabled:opacity-30"
                          aria-label={`Monter ${f.label}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    {method === 'manual' && (
                      <Input
                        type="number"
                        aria-label={f.label}
                        className="h-10 w-20 text-center font-display text-xl"
                        value={v}
                        min={f.min ?? undefined}
                        max={f.max ?? undefined}
                        onChange={(e) => set(id, Number(e.target.value) || 0)}
                      />
                    )}
                    {method === 'roll' && (
                      <Select
                        aria-label={f.label}
                        className="h-10 w-24"
                        disabled={!rolled}
                        value={assigned[id] ?? ''}
                        onChange={(e) => {
                          const i = e.target.value === '' ? undefined : Number(e.target.value);
                          setAssigned((a) => {
                            const next = { ...a };
                            if (i === undefined) delete next[id];
                            else next[id] = i;
                            return next;
                          });
                          if (i !== undefined && rolled) set(id, rolled[i]!);
                        }}
                      >
                        <option value="">—</option>
                        {rolled?.map((r, i) => {
                          const usedBy = Object.entries(assigned).find(
                            ([fid, idx]) => idx === i && fid !== id,
                          );
                          return (
                            <option key={i} value={i} disabled={!!usedBy}>
                              {r}
                            </option>
                          );
                        })}
                      </Select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step.kind === 'review' && (
          <div className="flex flex-col gap-6">
            <CharacterSheet
              system={system}
              name={name}
              portraitUrl={portrait}
              data={data}
              isGM={isGM}
              canEdit={() => false}
            />
          </div>
        )}
      </div>

      {stepIssues.length > 0 && (
        <ul className="hatch border border-ochre-400/40 px-4 py-3 text-sm text-ochre-400">
          {stepIssues.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          icon={<ChevronLeft className="h-4 w-4" />}
          disabled={index === 0}
          onClick={() => setIndex((i) => i - 1)}
        >
          Précédent
        </Button>
        {step.kind === 'review' ? (
          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={stepIssues.length > 0}
            icon={<Check className="h-4 w-4" />}
            onClick={create}
          >
            Créer le personnage
          </Button>
        ) : (
          <Button variant="primary" disabled={stepIssues.length > 0} onClick={() => setIndex((i) => i + 1)}>
            Suivant <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
