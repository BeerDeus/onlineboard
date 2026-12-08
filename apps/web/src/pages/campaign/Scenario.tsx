import '@xyflow/react/dist/base.css';
import {
  addLink,
  nextNodes,
  placeAfter,
  progress,
  removeLink,
  SCENARIO_KIND_LABELS,
  SCENARIO_KINDS,
  SCENARIO_STATUS_LABELS,
  type ScenarioKind,
  type ScenarioNode,
  type ScenarioStatus,
} from '@onlineboard/engine';
import type { Scene, WithId } from '@onlineboard/shared';
import {
  Background,
  type Connection,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { BookOpen, GitBranch, Map as MapIcon, Play, Plus, Trash2, Users, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useActors } from '@/features/characters/hooks';
import { useJournal } from '@/features/journal/hooks';
import {
  createNode,
  deleteNode,
  type Graph,
  launchNode,
  moveNode,
  saveNode,
  subscribeScenario,
} from '@/features/scenario/api';
import { subscribeScenes } from '@/features/table/api';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

const STATUS_TONE: Record<ScenarioStatus, string> = {
  todo: 'text-vellum-400',
  active: 'text-ochre-400',
  done: 'text-verdigris-400',
  skipped: 'text-night-500 line-through',
};
const KIND_EDGE: Record<ScenarioKind, string> = {
  chapter: 'var(--color-wax-400)',
  scene: 'var(--color-vellum-300)',
  event: 'var(--color-lapis-400)',
  ending: 'var(--color-crimson-500)',
};

const blank = (kind: ScenarioKind, x: number, y: number): ScenarioNode => ({
  title: kind === 'chapter' ? 'Nouveau chapitre' : kind === 'ending' ? 'Dénouement' : 'Nouvelle scène',
  kind,
  x,
  y,
  links: [],
  status: 'todo',
  sceneId: null,
  journalIds: [],
  actorIds: [],
  notes: '',
});

type FlowData = { n: ScenarioNode; scene: string | null; handouts: number; npcs: number };
type FlowNode = Node<FlowData, 'story'>;

const StoryNode = memo(function StoryNode({ data, selected }: NodeProps<FlowNode>) {
  const { n } = data;
  const handle = '!h-3.5 !w-3.5 !rounded-none !border-0 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]';
  return (
    // Les poignees sont hors du panneau : son clip-path les rognerait (et la souris passerait au travers)
    <div className="relative">
      <Handle type="target" position={Position.Left} className={cn(handle, '!bg-night-500')} />
      <div
        className={cn(
          'panel w-[240px] px-4 py-3 [--cut:12px]',
          n.kind === 'chapter' && '[--edge:var(--color-wax-400)]',
          n.kind === 'ending' && '[--edge:var(--color-crimson-500)]',
          // Le fond de .panel-active est translucide : opaque ici, le canevas n'a pas de fond dessous
          n.status === 'active' &&
            'shadow-[0_0_24px_-6px_var(--color-ochre-400)] [--edge:var(--color-ochre-400)] [--fill:color-mix(in_oklab,var(--color-ochre-400)_12%,var(--color-night-900))]',
          selected && 'outline outline-1 outline-offset-4 outline-wax-400/70',
          n.status === 'skipped' && 'opacity-50',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="label-mono text-[9px] text-wax-400">{SCENARIO_KIND_LABELS[n.kind]}</span>
          <span className={cn('font-mono text-[9px] uppercase', STATUS_TONE[n.status])}>
            {SCENARIO_STATUS_LABELS[n.status]}
          </span>
        </div>
        <p className="mt-1 font-display text-lg leading-tight text-vellum-50">{n.title}</p>
        {(data.scene || data.handouts > 0 || data.npcs > 0) && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-vellum-400">
            {data.scene && (
              <span className="flex max-w-full items-center gap-1 truncate">
                <MapIcon className="h-3 w-3 shrink-0" /> {data.scene}
              </span>
            )}
            {data.handouts > 0 && (
              <span className="flex items-center gap-1">
                <BookOpen className="h-3 w-3" /> {data.handouts}
              </span>
            )}
            {data.npcs > 0 && (
              <span className="flex items-center gap-1">
                <Users className="h-3 w-3" /> {data.npcs}
              </span>
            )}
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Right} className={cn(handle, '!bg-wax-500')} />
    </div>
  );
});

const nodeTypes = { story: StoryNode };
const NO_SCENES: WithId<Scene>[] = [];
const NO_GRAPH: Graph = {};

export function Scenario() {
  return (
    <ReactFlowProvider>
      <ScenarioInner />
    </ReactFlowProvider>
  );
}

function ScenarioInner() {
  const { campaign, me } = useCampaignContext();
  const cid = campaign.id;
  const sub = useSubscription<Graph>(`scenario:${cid}`, (ok, ko) => subscribeScenario(cid, ok, ko));
  const scenes =
    useSubscription<WithId<Scene>[]>(`scenes:${cid}`, (ok, ko) => subscribeScenes(cid, ok, ko)).data ??
    NO_SCENES;
  const journal = useJournal(cid, me.id, true).data ?? [];
  const actors = useActors(cid, me.id, true).data ?? [];
  const graph = sub.data ?? NO_GRAPH;
  const [params, setParams] = useSearchParams();
  const selected = params.get('node');
  const select = (id: string | null) => setParams(id ? { node: id } : {}, { replace: true });
  const rf = useReactFlow();
  const author = { uid: me.id, name: me.displayName, color: me.color };

  const sceneName = useMemo(() => new Map(scenes.map((s) => [s.id, s.name])), [scenes]);

  const derived: FlowNode[] = useMemo(
    () =>
      Object.entries(graph).map(([id, n]) => ({
        id,
        type: 'story',
        position: { x: n.x, y: n.y },
        selected: id === selected,
        deletable: false,
        data: {
          n,
          scene: n.sceneId ? (sceneName.get(n.sceneId) ?? null) : null,
          handouts: n.journalIds.length,
          npcs: n.actorIds.length,
        },
      })),
    [graph, selected, sceneName],
  );
  // Etat local React Flow (dimensions mesurees, glisser en cours) resynchronise sur le serveur
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]));
      return derived.map((d) => {
        const p = old.get(d.id);
        return p ? { ...p, ...d, position: p.dragging ? p.position : d.position } : d;
      });
    });
  }, [derived]);
  // Cadrage apres ajout, une fois le nouveau noeud mesure : petit graphe = tout voir, grand = centrer
  const frameOn = (id: string, x: number, y: number, tries = 60) => {
    if (!rf.getInternalNode(id)?.measured?.width) {
      if (tries > 0) requestAnimationFrame(() => frameOn(id, x, y, tries - 1));
      return;
    }
    if (rf.getNodes().length < 8) rf.fitView({ padding: '56px', maxZoom: 1, duration: 250 });
    else rf.setCenter(x + 120, y + 50, { zoom: rf.getZoom(), duration: 250 });
  };
  const edges: Edge[] = useMemo(
    () =>
      Object.entries(graph).flatMap(([id, n]) =>
        n.links
          .filter((l) => graph[l.to])
          .map((l) => {
            const lit = n.status === 'done' || n.status === 'active';
            return {
              id: `${id}->${l.to}`,
              source: id,
              target: l.to,
              type: 'smoothstep',
              label: l.label || undefined,
              labelStyle: { fill: 'var(--color-vellum-300)', fontFamily: 'var(--font-mono)', fontSize: 10 },
              labelBgStyle: { fill: 'var(--color-night-900)' },
              labelBgPadding: [6, 3] as [number, number],
              style: {
                stroke: lit ? KIND_EDGE[n.kind] : 'var(--color-night-500)',
                strokeWidth: lit ? 1.8 : 1.2,
                strokeDasharray: graph[l.to]!.status === 'skipped' ? '4 4' : undefined,
              },
              markerEnd: {
                type: MarkerType.ArrowClosed,
                color: lit ? KIND_EDGE[n.kind] : 'var(--color-night-500)',
              },
            };
          }),
      ),
    [graph],
  );

  const add = async (kind: ScenarioKind, from: string | null = null, label = '') => {
    try {
      let pos = placeAfter(graph, from, 300);
      if (!from) {
        const vp = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
        pos = { x: vp.x - 120, y: vp.y - 50 };
      }
      const id = await createNode(cid, blank(kind, pos.x, pos.y));
      select(id);
      if (from && graph[from]) await saveNode(cid, from, addLink(graph[from]!, id, label, from));
      frameOn(id, pos.x, pos.y);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const connect = (c: Connection) => {
    const src = graph[c.source];
    if (!src || c.source === c.target) return;
    saveNode(cid, c.source, addLink(src, c.target, '', c.source)).catch((e) => toast.error(errorMessage(e)));
  };

  if (sub.loading) return <FullPageSpinner />;
  const prog = progress(graph);
  const count = Object.keys(graph).length;

  return (
    <>
      <PageHeader
        eyebrow="Fil de l’intrigue"
        title="Scénario"
        description="Chapitres, scènes, événements et dénouements reliés par les choix des joueurs. « Lancer » active la carte, révèle les aides de jeu et annonce la scène."
        actions={
          <div className="flex items-center gap-3">
            {count > 0 && (
              <span className="font-mono text-[11px] text-vellum-400">
                {prog.done}/{prog.total} jouées
              </span>
            )}
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => add(count ? 'scene' : 'chapter')}
            >
              {count ? 'Nouvelle scène' : 'Premier chapitre'}
            </Button>
          </div>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <div
          className="panel relative h-[68vh] min-h-[420px] overflow-hidden [--cut:18px] [--fill:var(--color-night-950)]"
          data-testid="scenario-canvas"
        >
          <ReactFlow<FlowNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            forceColorMode="dark"
            fitView
            fitViewOptions={{ padding: '56px', maxZoom: 1 }}
            minZoom={0.2}
            maxZoom={1.6}
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={['Backspace', 'Delete']}
            onNodeClick={(_, n) => select(n.id)}
            onPaneClick={() => select(null)}
            onNodesChange={(changes) => setNodes((list) => changes.applyTo(list))}
            onNodeDragStop={(_, n) => {
              moveNode(cid, n.id, Math.round(n.position.x), Math.round(n.position.y)).catch((e) =>
                toast.error(errorMessage(e)),
              );
            }}
            onConnect={connect}
            onEdgesDelete={(list) => {
              for (const e of list) {
                const src = graph[e.source];
                if (src)
                  saveNode(cid, e.source, removeLink(src, e.target)).catch((err) =>
                    toast.error(errorMessage(err)),
                  );
              }
            }}
          >
            <Background gap={28} size={1} color="var(--color-night-700)" />
            <Controls showInteractive={false} className="scenario-controls" />
          </ReactFlow>
          {count === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="panel panel-ornate pointer-events-auto flex max-w-sm flex-col items-center gap-3 p-8 text-center [--cut:20px]">
                <GitBranch className="h-6 w-6 text-wax-400" />
                <h3 className="text-2xl text-vellum-50">Une page blanche</h3>
                <p className="text-sm text-vellum-400">
                  Crée un premier chapitre, puis tire des liens entre les scènes : chaque lien est un choix
                  possible.
                </p>
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => add('chapter')}>
                  Premier chapitre
                </Button>
              </div>
            </div>
          )}
        </div>
        <aside className="min-w-0">
          {selected && graph[selected] ? (
            <Inspector
              key={selected}
              cid={cid}
              id={selected}
              graph={graph}
              scenes={scenes}
              journal={journal.filter((j) => j.kind !== 'note')}
              actors={actors}
              onAddNext={(label) => add('scene', selected, label)}
              onLaunch={async () => {
                try {
                  await launchNode(cid, graph, selected, author);
                  toast.success(`« ${graph[selected]!.title} » est lancée.`, {
                    action: {
                      label: 'Ouvrir la table',
                      onClick: () => window.location.assign(`/play/${cid}`),
                    },
                  });
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
              onDeleted={() => select(null)}
              onSelect={select}
            />
          ) : (
            <div className="hatch flex flex-col gap-2 border border-dashed border-night-600 px-5 py-10 text-sm text-vellum-400">
              <p className="font-display text-lg text-vellum-200">Aucun nœud sélectionné</p>
              <p>
                Clique un nœud pour le détailler. Glisse depuis le losange orange d’un nœud vers un autre pour
                créer une suite.
              </p>
              <p>Sélectionne un lien puis Suppr pour l’effacer.</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Inspector({
  cid,
  id,
  graph,
  scenes,
  journal,
  actors,
  onAddNext,
  onLaunch,
  onDeleted,
  onSelect,
}: {
  cid: string;
  id: string;
  graph: Graph;
  scenes: WithId<Scene>[];
  journal: Array<{ id: string; title: string; kind: string; readers: string[] }>;
  actors: Array<{ id: string; name: string; kind: string }>;
  onAddNext: (label: string) => void;
  onLaunch: () => Promise<void>;
  onDeleted: () => void;
  onSelect: (id: string) => void;
}) {
  const server = graph[id]!;
  const [n, setN] = useState<ScenarioNode>(server);
  const [dirty, setDirty] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [nextLabel, setNextLabel] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Le serveur fait foi tant que rien n'est en cours d'edition (statuts lances, positions…)
  useEffect(() => {
    if (!dirty) setN(server);
  }, [server, dirty]);

  const pending = useRef<ScenarioNode | null>(null);
  const linksEdited = useRef(false);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    pending.current = null;
    if (!next) return Promise.resolve();
    // Position (et liens, sauf s'ils ont ete edites ici) : ceux du serveur, modifies sur le canevas
    const live = graph[id];
    const links = linksEdited.current || !live ? next.links : live.links;
    linksEdited.current = false;
    return saveNode(cid, id, { ...next, links, x: live?.x ?? next.x, y: live?.y ?? next.y }).catch((e) =>
      toast.error(errorMessage(e)),
    );
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  const edit = (patch: Partial<ScenarioNode>) => {
    const next = { ...n, ...patch };
    setN(next);
    setDirty(true);
    pending.current = next;
    if (patch.links) linksEdited.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      flush().then(() => setDirty(false));
    }, 700);
  };
  // Changement de noeud ou depart de la page : rien ne se perd
  useEffect(() => () => void flushRef.current(), []);
  const toggle = (key: 'journalIds' | 'actorIds', v: string) =>
    edit({ [key]: n[key].includes(v) ? n[key].filter((x) => x !== v) : [...n[key], v].slice(0, 20) });
  const next = nextNodes(graph, id);

  return (
    <div className="panel flex flex-col gap-4 p-4 [--cut:14px]">
      <div className="flex items-center justify-between">
        <span className="label-mono text-wax-400">{SCENARIO_KIND_LABELS[n.kind]}</span>
        <span className="font-mono text-[10px] text-vellum-400">
          {dirty ? 'Enregistrement…' : 'Enregistré'}
        </span>
      </div>
      <Field label="Titre">
        {(fid) => (
          <Input id={fid} value={n.title} maxLength={120} onChange={(e) => edit({ title: e.target.value })} />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          {(fid) => (
            <Select id={fid} value={n.kind} onChange={(e) => edit({ kind: e.target.value as ScenarioKind })}>
              {SCENARIO_KINDS.map((k) => (
                <option key={k} value={k}>
                  {SCENARIO_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Statut">
          {(fid) => (
            <Select
              id={fid}
              value={n.status}
              onChange={(e) => edit({ status: e.target.value as ScenarioStatus })}
            >
              {(Object.keys(SCENARIO_STATUS_LABELS) as ScenarioStatus[]).map((k) => (
                <option key={k} value={k}>
                  {SCENARIO_STATUS_LABELS[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Carte à activer">
        {(fid) => (
          <Select
            id={fid}
            value={n.sceneId ?? ''}
            onChange={(e) => edit({ sceneId: e.target.value || null })}
          >
            <option value="">Aucune</option>
            {scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Picker
        title="Aides de jeu à révéler"
        icon={<BookOpen className="h-3.5 w-3.5" />}
        empty="Aucune page dans le journal."
        items={journal.map((j) => ({
          id: j.id,
          label: j.title,
          meta: j.readers.includes('*') ? 'partagée' : '',
        }))}
        value={n.journalIds}
        onToggle={(v) => toggle('journalIds', v)}
      />
      <Picker
        title="PNJ & créatures"
        icon={<Users className="h-3.5 w-3.5" />}
        empty="Aucune fiche."
        items={actors.map((a) => ({ id: a.id, label: a.name, meta: a.kind === 'pc' ? 'PJ' : '' }))}
        value={n.actorIds}
        onToggle={(v) => toggle('actorIds', v)}
      />

      <Field label="Notes du MJ">
        {(fid) => (
          <Textarea
            id={fid}
            value={n.notes}
            rows={5}
            maxLength={8000}
            onChange={(e) => edit({ notes: e.target.value })}
            placeholder="Ce qui se passe, ce que savent les PNJ, les indices…"
          />
        )}
      </Field>

      <div>
        <p className="label-mono mb-1.5">Suites ({next.length})</p>
        <ul className="flex flex-col">
          {next.map((l) => (
            <li key={l.id} className="flex items-center gap-2 border-t border-night-800 py-1.5">
              <GitBranch className="h-3.5 w-3.5 shrink-0 text-vellum-400" />
              <button
                type="button"
                onClick={() => onSelect(l.id)}
                className="min-w-0 flex-1 truncate text-left text-sm text-vellum-200 hover:text-wax-300"
              >
                {graph[l.id]?.title}
              </button>
              <div className="w-28 shrink-0">
                <Input
                  value={n.links.find((x) => x.to === l.id)?.label ?? ''}
                  onChange={(e) =>
                    edit({
                      links: n.links.map((x) =>
                        x.to === l.id ? { ...x, label: e.target.value.slice(0, 80) } : x,
                      ),
                    })
                  }
                  placeholder="condition"
                  className="h-7 px-2 text-[11px]"
                  aria-label={`Condition vers ${graph[l.id]?.title}`}
                />
              </div>
              <button
                type="button"
                onClick={() => edit({ links: n.links.filter((x) => x.to !== l.id) })}
                className="p-1 text-vellum-400 hover:text-crimson-500"
                aria-label={`Retirer la suite ${graph[l.id]?.title}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onAddNext(nextLabel);
            setNextLabel('');
          }}
        >
          <Input
            value={nextLabel}
            onChange={(e) => setNextLabel(e.target.value)}
            placeholder="si… (facultatif)"
            className="h-8 text-xs"
            aria-label="Condition de la nouvelle suite"
          />
          <Button size="sm" type="submit" icon={<Plus className="h-3.5 w-3.5" />} disabled={dirty}>
            Suite
          </Button>
        </form>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-night-700 pt-3">
        <Button
          variant="primary"
          icon={<Play className="h-4 w-4" />}
          loading={launching}
          disabled={dirty}
          onClick={async () => {
            setLaunching(true);
            await onLaunch();
            setLaunching(false);
          }}
        >
          Lancer cette scène
        </Button>
        <Link
          to={`/play/${cid}`}
          className="text-xs text-vellum-400 underline-offset-4 hover:text-wax-300 hover:underline"
        >
          Table de jeu
        </Link>
        <Button
          size="icon"
          variant="ghost"
          className="ml-auto"
          aria-label="Supprimer le nœud"
          onClick={() => setConfirmDel(true)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDel}
        onOpenChange={setConfirmDel}
        title={`Supprimer « ${n.title} » ?`}
        description="Les liens vers ce nœud sont retirés. Les cartes et pages du journal ne sont pas touchées."
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          await deleteNode(cid, graph, id);
          onDeleted();
        }}
      />
    </div>
  );
}

function Picker({
  title,
  icon,
  empty,
  items,
  value,
  onToggle,
}: {
  title: string;
  icon: React.ReactNode;
  empty: string;
  items: Array<{ id: string; label: string; meta: string }>;
  value: string[];
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const chosen = items.filter((i) => value.includes(i.id));
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="label-mono flex w-full items-center gap-1.5 text-left hover:text-vellum-100"
        aria-expanded={open}
      >
        {icon} {title} ({chosen.length})
        <span className="ml-auto text-[10px] text-wax-400">{open ? 'Fermer' : 'Choisir'}</span>
      </button>
      {!open && chosen.length > 0 && (
        <p className="mt-1 text-xs text-vellum-300">{chosen.map((c) => c.label).join(' · ')}</p>
      )}
      {open && (
        <ul className="mt-1.5 flex max-h-48 flex-col overflow-y-auto">
          {items.length === 0 && <li className="text-xs text-vellum-400">{empty}</li>}
          {items.map((i) => (
            <li key={i.id}>
              <label className="flex cursor-pointer items-center gap-2 px-1 py-1 text-sm text-vellum-200 hover:bg-night-800">
                <input
                  type="checkbox"
                  checked={value.includes(i.id)}
                  onChange={() => onToggle(i.id)}
                  className="accent-wax-500"
                />
                <span className="flex-1 truncate">{i.label}</span>
                {i.meta && <span className="font-mono text-[9px] text-vellum-400">{i.meta}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
