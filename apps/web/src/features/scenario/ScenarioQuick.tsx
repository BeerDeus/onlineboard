import { nextNodes, rootNodes } from '@onlineboard/engine';
import { GitBranch, Play } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useTable } from '@/features/table/TableContext';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { type Graph, launchNode, subscribeScenario } from './api';

/** Onglet Scenes de la table (MJ) : noeud en cours et suites possibles, lancables sans quitter la table. */
export function ScenarioQuick() {
  const { cid, uid, myName, myColor } = useTable();
  const graph = useSubscription<Graph>(`scenario:${cid}`, (ok, ko) => subscribeScenario(cid, ok, ko)).data;
  const [busy, setBusy] = useState<string | null>(null);
  if (!graph || Object.keys(graph).length === 0) return null;
  const active = Object.entries(graph).find(([, n]) => n.status === 'active')?.[0] ?? null;
  const options = active ? nextNodes(graph, active) : rootNodes(graph).map((id) => ({ id, label: 'Début' }));

  const launch = async (id: string) => {
    setBusy(id);
    try {
      await launchNode(cid, graph, id, { uid, name: myName, color: myColor });
    } catch (e) {
      toast.error(errorMessage(e));
    }
    setBusy(null);
  };

  return (
    <section
      className="cut-sm border-l-2 border-wax-400 bg-night-900/70 px-3 py-2.5"
      aria-label="Fil du scénario"
    >
      <div className="flex items-center justify-between">
        <p className="label-mono flex items-center gap-1.5 text-wax-400">
          <GitBranch className="h-3.5 w-3.5" /> Fil du scénario
        </p>
        <Link
          to={`/app/c/${cid}/scenario`}
          className="font-mono text-[10px] text-vellum-400 hover:text-wax-300"
        >
          Ouvrir
        </Link>
      </div>
      <p className="mt-1 font-display text-base text-vellum-50">
        {active ? graph[active]!.title : <span className="text-vellum-400">Rien n’est encore lancé</span>}
      </p>
      {options.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {options.map((o) => (
            <li key={o.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-vellum-200">
                {graph[o.id]?.title}
                {o.label && <span className="ml-1.5 font-mono text-[10px] text-vellum-400">{o.label}</span>}
              </span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => launch(o.id)}
                aria-label={`Lancer ${graph[o.id]?.title}`}
                className="flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] uppercase text-wax-300 hover:bg-night-800 disabled:opacity-50"
              >
                <Play className="h-3 w-3" /> Lancer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
