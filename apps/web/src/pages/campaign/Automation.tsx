import type { ScriptDoc, TriggerDoc, WithId } from '@onlineboard/shared';
import { Code2, Pencil, Play, Plus, Trash2, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  createScript,
  deleteScript,
  deleteTrigger,
  saveScript,
  setTriggerEnabled,
} from '@/features/automation/api';
import { describeTrigger } from '@/features/automation/describe';
import { useScripts, useTriggers } from '@/features/automation/hooks';
import { runScript, type ScriptResult, type ScriptWorld } from '@/features/automation/sandbox';
import { SCRIPT_API, SCRIPT_EXAMPLE } from '@/features/automation/scriptDocs';
import { TriggerEditor } from '@/features/automation/TriggerEditor';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { EmptyState } from '@/ui/EmptyState';
import { Input } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';

const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)));

/** Monde fictif pour « Tester » un script hors de la table (rien n'est applique). */
const TEST_WORLD: ScriptWorld = {
  event: 'manual',
  token: {
    id: 'test',
    name: 'Ayla (essai)',
    x: 105,
    y: 105,
    hidden: false,
    conditions: [],
    bar: { value: 12, max: 12 },
    player: true,
  },
  tokens: [
    {
      id: 'test',
      name: 'Ayla (essai)',
      x: 105,
      y: 105,
      hidden: false,
      conditions: [],
      bar: { value: 12, max: 12 },
      player: true,
    },
    {
      id: 'goule',
      name: 'Goule',
      x: 385,
      y: 105,
      hidden: false,
      conditions: [],
      bar: { value: 9, max: 9 },
      player: false,
    },
  ],
  region: 'Dalle piégée',
  round: 1,
  regions: [{ id: 'r1', name: 'Fosse', x: 455, y: 245 }],
  doors: [{ id: 'door', open: false, locked: true }],
  args: {},
};

export function Automation() {
  const { campaign, me } = useCampaignContext();
  const cid = campaign.id;
  const triggers = useTriggers(cid);
  const scripts = useScripts(cid);
  const [tab, setTab] = useState<'triggers' | 'scripts'>('triggers');
  const [editing, setEditing] = useState<WithId<TriggerDoc> | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        eyebrow="Pièges, événements, scripts"
        title="Automatisation"
        description="« Quand… si… alors… » sans code, ou des scripts JavaScript pour les cas plus fins. Tout s’exécute dans ton navigateur pendant la partie : sans MJ à la table, rien ne se déclenche."
        actions={
          tab === 'triggers' ? (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Nouveau déclencheur
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => run(createScript(cid, 'Nouveau script', SCRIPT_EXAMPLE))}
            >
              Nouveau script
            </Button>
          )
        }
      />
      <div className="mb-5 flex gap-1 border-b border-night-700" role="tablist">
        {(
          [
            ['triggers', 'Déclencheurs', triggers?.length ?? 0],
            ['scripts', 'Scripts', scripts?.length ?? 0],
          ] as const
        ).map(([k, label, n]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'px-4 py-2.5 text-sm transition-colors',
              tab === k
                ? 'text-vellum-50 shadow-[inset_0_-2px_0_var(--color-wax-400)]'
                : 'text-vellum-400 hover:text-vellum-100',
            )}
          >
            {label}{' '}
            <span className="font-mono text-[11px] text-vellum-400">{String(n).padStart(2, '0')}</span>
          </button>
        ))}
      </div>

      {tab === 'triggers' ? (
        !triggers?.length ? (
          <EmptyState
            icon={<Zap className="h-6 w-6" />}
            title="Aucun déclencheur"
            description="Trace une région à la table (outil « Régions & pièges », touche R) puis ajoute-lui un piège, ou crée un déclencheur d’événement ici."
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {triggers.map((t) => (
              <li key={t.id} className="panel flex items-center gap-4 px-4 py-3 [--cut:10px]">
                <input
                  type="checkbox"
                  checked={t.enabled}
                  onChange={(e) => run(setTriggerEnabled(cid, t.id, e.target.checked))}
                  aria-label={`Activer ${t.name}`}
                  className="accent-wax-500"
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'font-display text-lg',
                      t.enabled ? 'text-vellum-50' : 'text-vellum-400 line-through',
                    )}
                  >
                    {t.name}
                  </p>
                  <p className="text-xs text-vellum-400">{describeTrigger(t)}</p>
                </div>
                <span className="font-mono text-[11px] text-vellum-400" title="Déclenchements">
                  ×{t.fired}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => setEditing(t)}
                >
                  Modifier
                </Button>
                <button
                  type="button"
                  onClick={() => run(deleteTrigger(cid, t.id))}
                  aria-label={`Supprimer ${t.name}`}
                  className="p-1 text-vellum-400 hover:text-crimson-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ScriptsTab cid={cid} scripts={scripts ?? []} />
      )}

      <TriggerEditor
        cid={cid}
        uid={me.id}
        open={creating || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false);
            setEditing(null);
          }
        }}
        trigger={editing}
      />
    </>
  );
}

function ScriptsTab({ cid, scripts }: { cid: string; scripts: WithId<ScriptDoc>[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const current = scripts.find((s) => s.id === sel) ?? scripts[0] ?? null;
  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr_20rem]">
      <ul className="flex flex-col">
        {scripts.length === 0 && <p className="text-sm text-vellum-400">Aucun script.</p>}
        {scripts.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setSel(s.id)}
              className={cn(
                'flex w-full items-center gap-2 border-l px-3 py-2 text-left text-sm',
                current?.id === s.id
                  ? 'border-wax-400 bg-gradient-to-r from-wax-500/10 to-transparent text-vellum-50'
                  : 'border-night-700 text-vellum-300 hover:text-vellum-50',
              )}
            >
              <Code2 className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{s.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {current ? <ScriptEditor key={current.id} cid={cid} script={current} /> : <div />}
      <ApiReference />
    </div>
  );
}

function ScriptEditor({ cid, script }: { cid: string; script: WithId<ScriptDoc> }) {
  const [name, setName] = useState(script.name);
  const [code, setCode] = useState(script.code);
  const [result, setResult] = useState<ScriptResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [del, setDel] = useState(false);
  const dirty = name !== script.name || code !== script.code;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ name, code });
  latest.current = { name, code };
  useEffect(() => {
    if (!dirty) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => run(saveScript(cid, script.id, latest.current)), 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [cid, script.id, dirty, name, code]);
  // Sauvegarde a la sortie
  useEffect(
    () => () => {
      const l = latest.current;
      if (l.name !== script.name || l.code !== script.code)
        void saveScript(cid, script.id, l).catch(() => undefined);
    },
    [cid, script],
  );
  const lines = useMemo(() => code.split('\n').length, [code]);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label="Éditeur de script">
      <div className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Nom du script"
          maxLength={80}
        />
        <span className="w-24 text-right font-mono text-[10px] text-vellum-400">
          {dirty ? 'modifié…' : 'enregistré'}
        </span>
      </div>
      <textarea
        value={code}
        onChange={(e) => setCode(e.target.value)}
        spellCheck={false}
        aria-label="Code du script"
        rows={Math.min(28, Math.max(12, lines + 2))}
        maxLength={20000}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const t = e.currentTarget;
            const s = t.selectionStart;
            setCode(`${code.slice(0, s)}  ${code.slice(t.selectionEnd)}`);
            requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
          }
        }}
        className="cut-sm w-full resize-y bg-night-950 p-4 font-mono text-[13px] leading-relaxed text-vellum-100 shadow-[inset_0_0_0_1px_var(--color-night-700)] outline-none focus:shadow-[inset_0_0_0_1px_var(--color-wax-400)]"
      />
      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          icon={<Play className="h-3.5 w-3.5" />}
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            setResult(await runScript(code, TEST_WORLD));
            setTesting(false);
          }}
        >
          Tester (à blanc)
        </Button>
        <span className="text-xs text-vellum-400">
          Aucune action n’est appliquée : on liste ce que le script ferait.
        </span>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          icon={<Trash2 className="h-3.5 w-3.5" />}
          onClick={() => setDel(true)}
        >
          Supprimer
        </Button>
      </div>
      {result && (
        <output
          className="cut-sm flex flex-col gap-1 bg-night-900 p-3 font-mono text-xs"
          aria-label="Résultat du test"
        >
          <p className={result.error ? 'text-crimson-500' : 'text-verdigris-400'}>
            {result.error ? `✗ ${result.error}` : `✓ ${result.commands.length} action(s) en ${result.ms} ms`}
          </p>
          {result.commands.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: liste figee
            <p key={i} className="text-vellum-200">
              {String(i + 1).padStart(2, '0')} {c.op}{' '}
              <span className="text-vellum-400">
                {c.op === 'roll'
                  ? `${c.label} ${c.result.breakdown}`
                  : JSON.stringify({ ...c, op: undefined })}
              </span>
            </p>
          ))}
          {result.logs.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: liste figee
            <p key={`l${i}`} className="text-ochre-400">
              › {l}
            </p>
          ))}
        </output>
      )}
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        title={`Supprimer « ${script.name} » ?`}
        description="Les déclencheurs qui l’exécutent signaleront une erreur."
        confirmLabel="Supprimer"
        danger
        onConfirm={() => void run(deleteScript(cid, script.id))}
      />
    </section>
  );
}

function ApiReference() {
  return (
    <aside
      className="panel flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4 [--cut:12px]"
      aria-label="API des scripts"
    >
      <p className="label-mono text-wax-400">API « ob »</p>
      <p className="text-xs leading-relaxed text-vellum-400">
        Le script reçoit l’objet <code className="font-mono text-vellum-200">ob</code>. Bac à sable QuickJS :
        pas de réseau, pas de page, 1 s et 16 Mo au plus, 60 actions par exécution.
      </p>
      <dl className="flex flex-col gap-2.5">
        {SCRIPT_API.map(([sig, doc]) => (
          <div key={sig}>
            <dt className="font-mono text-[12px] text-vellum-100">{sig}</dt>
            <dd className="text-[11px] leading-snug text-vellum-400">{doc}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
