import { Code2, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/features/table/TableContext';
import { errorMessage } from '@/lib/errors';
import { useAutomation } from './AutomationRunner';
import { useScripts, useTriggers } from './hooks';

/** Bloc MJ de l'onglet Tirages : declencheurs manuels et scripts a lancer. */
export function AutomationQuick() {
  const { cid, selectedId } = useTable();
  const auto = useAutomation();
  const manual = (useTriggers(cid) ?? []).filter((t) => t.event.type === 'manual');
  const scripts = useScripts(cid) ?? [];
  if (!auto) return null;
  const btn =
    'cut-sm flex h-7 w-7 items-center justify-center bg-night-800 text-wax-400 hover:bg-wax-500 hover:text-vellum-50';
  return (
    <section aria-label="Automatisation">
      <p className="label-mono mb-2 flex items-center gap-1.5 text-wax-400">
        <Zap className="h-3.5 w-3.5" /> Automatisation
        <span
          className={`ml-auto font-mono text-[10px] normal-case ${auto.leader ? 'text-verdigris-400' : 'text-vellum-400'}`}
          title={
            auto.leader
              ? 'Ce navigateur exécute les déclencheurs'
              : 'Un autre onglet MJ exécute les déclencheurs'
          }
        >
          {auto.leader ? '● active ici' : '○ autre onglet'}
        </span>
      </p>
      {manual.length === 0 && scripts.length === 0 && (
        <p className="text-xs text-vellum-400">
          Déclencheurs « Bouton du MJ » et scripts apparaîtront ici (atelier « Automatisation »).
        </p>
      )}
      <ul className="flex flex-col">
        {manual.map((t) => (
          <li key={t.id} className="flex items-center gap-2 border-t border-night-800 py-1.5">
            <Zap className="h-3.5 w-3.5 text-vellum-400" />
            <span className="min-w-0 flex-1 truncate text-sm text-vellum-200">{t.name}</span>
            <button
              type="button"
              disabled={!t.enabled}
              onClick={() => auto.fire(t).catch((e) => toast.error(errorMessage(e)))}
              aria-label={`Déclencher ${t.name}`}
              className={`${btn} disabled:opacity-40`}
            >
              <Zap className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        {scripts.map((s) => (
          <li key={s.id} className="flex items-center gap-2 border-t border-night-800 py-1.5">
            <Code2 className="h-3.5 w-3.5 text-vellum-400" />
            <span className="min-w-0 flex-1 truncate text-sm text-vellum-200">{s.name}</span>
            <button
              type="button"
              onClick={() =>
                auto
                  .runScriptDoc(s, selectedId)
                  .then((r) => !r.error && toast.success(`« ${s.name} » : ${r.commands.length} action(s).`))
              }
              aria-label={`Exécuter ${s.name}`}
              title="Exécuter (sur le jeton sélectionné s’il y en a un)"
              className={btn}
            >
              <Code2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
