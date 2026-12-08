import { type CombatState, computeSheet, currentId, EMPTY_COMBAT, type WallKind } from '@onlineboard/engine';
import type {
  Drawing,
  LightDoc,
  RegionDoc,
  Scene,
  TableState,
  Token,
  WallDoc,
  WithId,
} from '@onlineboard/shared';
import {
  BookOpen,
  Box,
  ChevronLeft,
  Eye,
  Layers,
  Map as MapIcon,
  MessageSquare,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Play,
  ScrollText,
  Shapes,
  Square,
  Swords,
  Users,
} from 'lucide-react';
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { BoardCallbacks, BoardEngine, RemoteCursor, Tool } from '@/board/BoardEngine';
import { AudioPanel } from '@/features/audio/AudioPanel';
import { SoundProvider } from '@/features/audio/SoundContext';
import { SoundControl } from '@/features/audio/SoundControl';
import { AutomationProvider } from '@/features/automation/AutomationRunner';
import { addRegion, subscribeRegions } from '@/features/automation/api';
import { RegionEditor } from '@/features/automation/RegionEditor';
import { endSession, startSession } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { useActors } from '@/features/characters/hooks';
import { subscribeCombat } from '@/features/combat/api';
import { useSystem } from '@/features/rules/hooks';
import { WaitingRoom } from '@/features/session/WaitingRoom';
import {
  addLight,
  addWalls,
  deleteLight,
  deleteWalls,
  setDoorOpen,
  subscribeLights,
  subscribeWalls,
  updateLight,
} from '@/features/vision/api';
import { VisionEditor } from '@/features/vision/VisionEditor';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useIsMobile } from '@/lib/useMediaQuery';
import { useSubscription } from '@/lib/useSubscription';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { LogoMark } from '@/ui/Logo';
import {
  addDrawing,
  createToken,
  deleteToken,
  setActiveScene,
  subscribeDrawings,
  subscribeScene,
  subscribeScenes,
  subscribeTableState,
  subscribeTokens,
  updateToken,
} from './api';
import { BoardCanvas } from './BoardCanvas';
import { CharactersPanel } from './CharactersPanel';
import { ChatPanel } from './ChatPanel';
import { CombatPanel } from './CombatPanel';
import { Hotbar } from './Hotbar';
import { JournalPanel } from './JournalPanel';
import { PlayersPanel } from './PlayersPanel';
import {
  announcePresence,
  type CursorEntry,
  cursorWriter,
  dragWriter,
  joinRealtime,
  type PresenceEntry,
  sendPing,
  subscribeCursors,
  subscribeDrags,
  subscribePings,
  subscribePresence,
} from './realtime';
import { ScenesPanel } from './ScenesPanel';
import { SheetWindow } from './SheetWindow';
import { ShowcaseOverlay } from './ShowcaseOverlay';
import { type SidebarTab, TableContext, type TableContextValue } from './TableContext';
import { TokenInspector } from './TokenInspector';
import { placeAssetToken, type TokenPlacement, TokensPanel } from './TokensPanel';
import { Toolbar } from './Toolbar';
import { ToolsPanel } from './ToolsPanel';

const TableView3D = lazy(() => import('@/features/three/TableView3D'));

/** Onglets repris dans la barre basse sur telephone (les autres restent dans le panneau). */
const MOBILE_TABS: SidebarTab[] = ['chat', 'sheets', 'combat', 'journal', 'scenes'];

const EMPTY_STATE: TableState = { activeSceneId: null, forcedView: null };
const NO_WALLS: WithId<WallDoc>[] = [];
const NO_LIGHTS: WithId<LightDoc>[] = [];
const NO_REGIONS: WithId<RegionDoc>[] = [];

/** Point d'entree : salle d'attente pour les joueurs tant que la partie n'est pas lancee. */
export function TablePage() {
  const { campaign, isGM } = useCampaignContext();
  if (!isGM && campaign.status !== 'live') {
    return (
      <div className="flex min-h-full flex-col">
        <header className="flex h-14 items-center gap-3 px-4 sm:px-8">
          <Link
            to={`/app/c/${campaign.id}`}
            className="label-mono flex items-center gap-1.5 hover:text-vellum-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Retour à la campagne
          </Link>
        </header>
        <main className="flex-1 px-4">
          <WaitingRoom />
        </main>
      </div>
    );
  }
  return <TableRoom />;
}

function TableRoom() {
  const { campaign, me, isGM, isOwner, members } = useCampaignContext();
  const cid = campaign.id;
  const uid = me.id;

  // ---------- Etat partage ----------
  const tableState = useSubscription<TableState>(`state:${cid}`, (ok, ko) =>
    subscribeTableState(cid, ok, ko),
  );
  const state = tableState.data ?? EMPTY_STATE;
  const gmScenes = useSubscription<WithId<Scene>[]>(isGM ? `scenes:${cid}` : null, (ok, ko) =>
    subscribeScenes(cid, ok, ko),
  );
  const scenes = gmScenes.data ?? [];

  const [gmSceneId, setGmSceneId] = useState<string | null>(null);
  // Le MJ suit la scene active par defaut, puis choisit librement
  useEffect(() => {
    if (!isGM || gmSceneId) return;
    const initial = state.activeSceneId ?? scenes[0]?.id ?? null;
    if (initial) setGmSceneId(initial);
  }, [isGM, gmSceneId, state.activeSceneId, scenes]);
  const sceneId = isGM ? gmSceneId : state.activeSceneId;

  const playerScene = useSubscription<WithId<Scene> | null>(
    !isGM && sceneId ? `scene:${cid}:${sceneId}` : null,
    (ok, ko) => subscribeScene(cid, sceneId!, ok, ko),
  );
  const [preview, setPreview] = useState<WithId<Scene> | null>(null);
  const baseScene = isGM ? (scenes.find((s) => s.id === sceneId) ?? null) : (playerScene.data ?? null);
  const scene = preview && preview.id === baseScene?.id ? preview : baseScene;

  const tokenSub = useSubscription<WithId<Token>[]>(
    sceneId ? `tokens:${cid}:${sceneId}:${isGM}` : null,
    (ok, ko) => subscribeTokens(cid, sceneId!, isGM, ok, ko),
  );
  const tokens = tokenSub.data ?? [];
  const drawingSub = useSubscription<WithId<Drawing>[]>(
    sceneId ? `drawings:${cid}:${sceneId}` : null,
    (ok, ko) => subscribeDrawings(cid, sceneId!, ok, ko),
  );
  const drawings = drawingSub.data ?? [];
  const wallSub = useSubscription<WithId<WallDoc>[]>(sceneId ? `walls:${cid}:${sceneId}` : null, (ok, ko) =>
    subscribeWalls(cid, sceneId!, ok, ko),
  );
  const walls = wallSub.data ?? NO_WALLS;
  const lightSub = useSubscription<WithId<LightDoc>[]>(
    sceneId ? `lights:${cid}:${sceneId}` : null,
    (ok, ko) => subscribeLights(cid, sceneId!, ok, ko),
  );
  const lights = lightSub.data ?? NO_LIGHTS;
  const regionSub = useSubscription<WithId<RegionDoc>[]>(
    isGM && sceneId ? `regions:${cid}:${sceneId}` : null,
    (ok, ko) => subscribeRegions(cid, sceneId!, ok, ko),
  );
  const regions = regionSub.data ?? NO_REGIONS;

  // ---------- Fiches (phase 3) ----------
  const systemSub = useSystem(cid);
  const system = systemSub.data ?? null;
  const actorSub = useActors(cid, uid, isGM);
  const actors = actorSub.data ?? [];
  const actorsById = useMemo(() => new Map(actors.map((a) => [a.id, a])), [actors]);
  const [openSheets, setOpenSheets] = useState<string[]>([]);
  const openSheet = useCallback(
    (id: string) => setOpenSheets((list) => [...list.filter((x) => x !== id), id].slice(-4)),
    [],
  );
  // Jetons lies : la jauge reflete la ressource de la fiche
  const displayTokens = useMemo(() => {
    const barId = system?.tokenBar;
    if (!system || !barId) return tokens;
    return tokens.map((t) => {
      const a = t.actorId ? actorsById.get(t.actorId) : undefined;
      if (!a) return t;
      const c = computeSheet(system, a.data as never);
      return {
        ...t,
        bar: {
          value: c.numbers[barId] ?? 0,
          max: c.numbers[`${barId}.max`] ?? 0,
          public: t.bar?.public ?? false,
        },
      };
    });
  }, [tokens, system, actorsById]);

  // ---------- Combat (phase 4) ----------
  const combatSub = useSubscription<CombatState>(`combat:${cid}`, (ok, ko) => subscribeCombat(cid, ok, ko));
  const combat = combatSub.data ?? EMPTY_COMBAT;
  const turnC = combat.active ? combat.combatants[currentId(combat) ?? ''] : undefined;
  // Un combattant cache ne trahit pas son tour aux joueurs
  const turnTokenId = turnC && (isGM || !turnC.hidden) ? turnC.tokenId : null;

  // ---------- Etat local ----------
  const [engine, setEngine] = useState<BoardEngine | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [drawColor, setDrawColor] = useState(me.color);
  const [tab, setTab] = useState<SidebarTab>(isGM ? 'scenes' : 'chat');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 900);
  const mobile = useIsMobile();
  const [placement, setPlacement] = useState<TokenPlacement>({ layer: 'token', hidden: false });
  const [ending, setEnding] = useState(false);
  const [wallKind, setWallKind] = useState<WallKind>('wall');
  const [selectedWall, setSelectedWall] = useState<string | null>(null);
  const [selectedLight, setSelectedLight] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  // Vue 3D : par defaut sur les scenes a decor 3D, sinon au choix de chacun
  const [view3d, setView3d] = useState(false);
  const hasDecor = !!scene?.decor;
  useEffect(() => {
    setView3d(hasDecor);
    if (hasDecor) setTool('select');
  }, [scene?.id, hasDecor]);

  // ---------- Temps reel ----------
  const [realtimeReady, setRealtimeReady] = useState(false);
  useEffect(() => joinRealtime(cid, uid, isOwner, setRealtimeReady), [cid, uid, isOwner]);

  const [presence, setPresence] = useState<PresenceEntry[]>([]);
  useEffect(() => {
    if (!realtimeReady) return;
    return subscribePresence(cid, setPresence);
  }, [cid, realtimeReady]);
  useEffect(() => {
    if (!realtimeReady) return;
    return announcePresence(cid, uid, { name: me.displayName, color: me.color, sceneId });
  }, [cid, uid, me.displayName, me.color, sceneId, realtimeReady]);

  const [cursors, setCursors] = useState<Record<string, CursorEntry>>({});
  const [drags, setDrags] = useState<Record<string, { x: number; y: number; by: string }>>({});
  const cursorRef = useRef<ReturnType<typeof cursorWriter> | null>(null);
  const dragRef = useRef<ReturnType<typeof dragWriter> | null>(null);
  useEffect(() => {
    if (!realtimeReady || !sceneId) return;
    cursorRef.current = cursorWriter(cid, sceneId, uid);
    dragRef.current = dragWriter(cid, sceneId, uid);
    const u1 = subscribeCursors(cid, sceneId, setCursors);
    const u2 = subscribeDrags(cid, sceneId, setDrags);
    const u3 = subscribePings(cid, sceneId, (p) => {
      if (p.by !== uid) engine?.ping(p.x, p.y, p.color);
    });
    return () => {
      u1();
      u2();
      u3();
      cursorRef.current?.dispose();
      cursorRef.current = null;
      dragRef.current = null;
      setCursors({});
      setDrags({});
    };
  }, [cid, sceneId, uid, realtimeReady, engine]);

  // ---------- Synchronisation du moteur ----------
  useEffect(() => engine?.setViewer({ uid, isGM, color: me.color }), [engine, uid, isGM, me.color]);
  useEffect(() => engine?.setScene(scene), [engine, scene]);
  useEffect(() => engine?.setTokens(displayTokens), [engine, displayTokens]);
  useEffect(() => engine?.setDrawings(drawings), [engine, drawings]);
  useEffect(() => engine?.setRemoteDrags(drags), [engine, drags]);
  useEffect(() => engine?.setTool(tool), [engine, tool]);
  useEffect(() => engine?.setTurnToken(turnTokenId), [engine, turnTokenId]);
  useEffect(() => engine?.setDrawColor(drawColor), [engine, drawColor]);
  useEffect(() => engine?.setWalls(wallSub.data ?? null), [engine, wallSub.data]);
  useEffect(() => engine?.setLights(lights), [engine, lights]);
  useEffect(() => engine?.setWallKind(wallKind), [engine, wallKind]);
  useEffect(() => engine?.setRegions(regions), [engine, regions]);
  // Remise a zero de l'exploration demandee par le MJ pendant la partie
  const resetAt = scene?.vision?.resetAt ?? 0;
  const lastReset = useRef<number | null>(null);
  useEffect(() => {
    if (lastReset.current !== null && resetAt > lastReset.current) engine?.resetExploration();
    lastReset.current = resetAt;
  }, [resetAt, engine]);
  useEffect(() => {
    if (tool !== 'walls') setSelectedWall(null);
    if (tool !== 'lights') setSelectedLight(null);
    if (tool !== 'regions') setSelectedRegion(null);
  }, [tool]);
  const nameOf = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  useEffect(() => {
    if (!engine) return;
    const list: RemoteCursor[] = Object.entries(cursors)
      .filter(([id]) => id !== uid)
      .map(([id, c]) => ({
        uid: id,
        name: nameOf.get(id)?.displayName ?? '?',
        color: nameOf.get(id)?.color ?? '#ebe2cd',
        ...c,
      }));
    engine.setCursors(list);
  }, [engine, cursors, uid, nameOf]);

  // Selection : on oublie un jeton disparu
  useEffect(() => {
    if (selectedId && !tokens.some((t) => t.id === selectedId)) setSelectedId(null);
  }, [tokens, selectedId]);
  useEffect(() => setSelectedId(null), [sceneId]);

  // Vue forcee par le MJ (joueurs) : on ignore une consigne ancienne a l'ouverture
  const lastNonce = useRef<number | null>(null);
  useEffect(() => {
    const fv = state.forcedView;
    if (!fv || isGM || !engine || fv.sceneId !== sceneId || fv.nonce === lastNonce.current) return;
    const first = lastNonce.current === null;
    lastNonce.current = fv.nonce;
    if (first && Date.now() - fv.nonce > 15000) return;
    engine.centerOn(fv.x, fv.y, fv.scale);
    toast.message('Le MJ attire ton regard ici.');
  }, [state.forcedView, engine, isGM, sceneId]);

  // ---------- Callbacks du plateau ----------
  const callbacks: BoardCallbacks = {
    onSelect: setSelectedId,
    onTokenDrag: (id, x, y) => dragRef.current?.move(id, x, y),
    onTokenDrop: (id, x, y) => {
      if (!sceneId) return;
      updateToken(cid, sceneId, id, { x, y })
        .catch((e) => toast.error(errorMessage(e)))
        .finally(() => dragRef.current?.end(id));
    },
    onCursor: (p) => cursorRef.current?.update(p),
    onTokenDoubleClick: (id) => {
      const t = tokens.find((x) => x.id === id);
      if (t?.actorId && actorsById.has(t.actorId)) openSheet(t.actorId);
    },
    onPing: (x, y) => sceneId && sendPing(cid, sceneId, uid, x, y, me.color),
    onWallAdd: (w) => {
      if (sceneId) addWalls(cid, sceneId, [w]).catch((e) => toast.error(errorMessage(e)));
    },
    onWallSelect: setSelectedWall,
    onDoorToggle: (id) => {
      const w = walls.find((x) => x.id === id);
      if (!w || !sceneId) return;
      if (w.locked && !isGM) {
        toast.message('La porte est verrouillée.');
        return;
      }
      setDoorOpen(cid, sceneId, id, !w.open).catch((e) => toast.error(errorMessage(e)));
    },
    onLightAdd: (x, y) => {
      if (!sceneId) return;
      addLight(cid, sceneId, { x, y, bright: 4, dim: 8, color: '#ffb347', intensity: 0.8, on: true })
        .then((id) => {
          setSelectedLight(id);
          engine?.selectLight(id);
        })
        .catch((e) => toast.error(errorMessage(e)));
    },
    onLightSelect: setSelectedLight,
    onLightMove: (id, x, y) => {
      if (sceneId) updateLight(cid, sceneId, id, { x, y }).catch((e) => toast.error(errorMessage(e)));
    },
    onMoveBlocked: () => toast.message('Un mur barre le passage.'),
    onRegionAdd: (points) => {
      if (!sceneId) return;
      addRegion(cid, sceneId, `Région ${regions.length + 1}`, points)
        .then((id) => {
          setSelectedRegion(id);
          engine?.selectRegion(id);
        })
        .catch((e) => toast.error(errorMessage(e)));
    },
    onRegionSelect: setSelectedRegion,
    onDrawEnd: (points) => {
      if (!sceneId || !scene) return;
      addDrawing(cid, sceneId, uid, points, drawColor, Math.max(2, scene.grid.size * 0.05)).catch((e) =>
        toast.error(errorMessage(e)),
      );
    },
  };

  const onDropAsset = useCallback(
    (payload: Parameters<typeof placeAssetToken>[2], cx: number, cy: number) => {
      if (!engine || !sceneId || !isGM) return;
      const pos = engine.snap(engine.screenToWorld(cx, cy), 1);
      placeAssetToken(cid, sceneId, payload, pos, placement)
        .then((id) => setSelectedId(id))
        .catch((e) => toast.error(errorMessage(e)));
    },
    [engine, sceneId, isGM, cid, placement],
  );

  const onDropActor = useCallback(
    (actorId: string, cx: number, cy: number) => {
      const a = actorsById.get(actorId);
      if (!engine || !sceneId || !isGM || !a) return;
      const pos = engine.snap(engine.screenToWorld(cx, cy), 1);
      createToken(cid, sceneId, {
        name: a.name,
        imageUrl: a.portraitUrl,
        assetId: null,
        x: pos.x,
        y: pos.y,
        ownerIds: a.ownerIds,
        actorId: a.id,
        layer: 'token',
        hidden: placement.hidden,
        color:
          a.kind === 'pc' ? (members.find((m) => a.ownerIds.includes(m.id))?.color ?? '#dc4f2f') : '#8b8471',
      })
        .then((id) => setSelectedId(id))
        .catch((e) => toast.error(errorMessage(e)));
    },
    [actorsById, engine, sceneId, isGM, cid, placement.hidden, members],
  );

  // ---------- Raccourcis clavier ----------
  const selected = displayTokens.find((t) => t.id === selectedId) ?? null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const map: Record<string, Tool> = {
        v: 'select',
        m: 'measure',
        d: 'draw',
        p: 'ping',
        w: 'walls',
        l: 'lights',
        r: 'regions',
      };
      if (map[k] && scene) {
        if (view3d) return;
        if (k === 'd' && !isGM && !scene.playersCanDraw) return;
        if ((k === 'w' || k === 'l' || k === 'r') && !isGM) return;
        setTool(map[k]);
        return;
      }
      if (k === 'f') engine?.fitScene();
      if (k === 'escape') {
        engine?.select(null);
        setTool('select');
      }
      if (isGM && sceneId && (k === 'delete' || k === 'backspace') && (selectedWall || selectedLight)) {
        e.preventDefault();
        if (selectedWall)
          deleteWalls(cid, sceneId, [selectedWall]).catch((err) => toast.error(errorMessage(err)));
        if (selectedLight)
          deleteLight(cid, sceneId, selectedLight).catch((err) => toast.error(errorMessage(err)));
        setSelectedWall(null);
        setSelectedLight(null);
        engine?.selectWall(null);
        engine?.selectLight(null);
        return;
      }
      if (!selected || !sceneId) return;
      const canMove = isGM || (selected.ownerIds.includes(uid) && !selected.locked);
      if (isGM && (k === 'delete' || k === 'backspace')) {
        e.preventDefault();
        deleteToken(cid, sceneId, selected.id).catch((err) => toast.error(errorMessage(err)));
      }
      if (isGM && k === 'h') updateToken(cid, sceneId, selected.id, { hidden: !selected.hidden });
      const dirs: Record<string, [number, number]> = {
        arrowup: [0, -1],
        arrowdown: [0, 1],
        arrowleft: [-1, 0],
        arrowright: [1, 0],
      };
      const dir = dirs[k];
      if (dir && canMove && scene && engine) {
        e.preventDefault();
        const step = scene.grid.size;
        const p = engine.snap(
          { x: selected.x + dir[0] * step, y: selected.y + dir[1] * step },
          selected.size,
        );
        if (!engine.canMoveTo(selected.id, p.x, p.y)) {
          toast.message('Un mur barre le passage.');
          return;
        }
        updateToken(cid, sceneId, selected.id, { x: p.x, y: p.y }).catch((err) =>
          toast.error(errorMessage(err)),
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, scene, sceneId, selected, isGM, uid, cid, selectedWall, selectedLight, view3d]);

  const ctx: TableContextValue = {
    cid,
    uid,
    isGM,
    isOwner,
    myName: me.displayName,
    myColor: me.color,
    engine,
    state,
    sceneId,
    setSceneId: setGmSceneId,
    scene,
    scenes,
    tokens,
    drawings,
    selectedId,
    setSelectedId: (id) => {
      setSelectedId(id);
      engine?.select(id);
    },
    tool,
    setTool,
    drawColor,
    setDrawColor,
    presence,
    realtimeReady,
    tab,
    setTab,
    setPreview,
    actors,
    system,
    openSheet,
    combat,
    walls,
    lights,
    wallKind,
    setWallKind,
    selectedWall,
    setSelectedWall: (id) => {
      setSelectedWall(id);
      engine?.selectWall(id);
    },
    regions,
    selectedRegion,
    setSelectedRegion: (id) => {
      setSelectedRegion(id);
      engine?.selectRegion(id);
    },
    selectedLight,
    setSelectedLight: (id) => {
      setSelectedLight(id);
      engine?.selectLight(id);
    },
  };
  // Joueur dans le brouillard sans jeton qui voit
  const blind =
    !isGM &&
    !!scene?.vision?.fog &&
    !tokens.some((t) => t.layer === 'token' && t.ownerIds.includes(uid) && (t.sight?.enabled ?? true));

  const online = presence.filter((p) => nameOf.has(p.uid));
  const activeName = scenes.find((s) => s.id === state.activeSceneId)?.name;
  const tabs: Array<[SidebarTab, string, ReactNode, boolean]> = [
    ['chat', 'Chat', <MessageSquare key="c" className="h-4 w-4" />, true],
    ['sheets', 'Fiches', <ScrollText key="f" className="h-4 w-4" />, true],
    ['journal', 'Journal', <BookOpen key="j" className="h-4 w-4" />, true],
    ['combat', 'Combat', <Swords key="k" className="h-4 w-4" />, true],
    ['tools', 'Tirages', <Layers key="o" className="h-4 w-4" />, true],
    ['scenes', 'Scènes', <MapIcon key="s" className="h-4 w-4" />, isGM],
    ['tokens', 'Jetons', <Shapes key="t" className="h-4 w-4" />, isGM],
    ['audio', 'Audio', <Music key="a" className="h-4 w-4" />, isGM],
    ['players', 'Joueurs', <Users key="p" className="h-4 w-4" />, true],
  ];

  return (
    <TableContext.Provider value={ctx}>
      <SoundProvider cid={cid} isGM={isGM}>
        <AutomationProvider>
          <div className="fixed inset-0 flex flex-col bg-night-950">
            {/* Barre superieure */}
            <header className="relative z-20 flex h-12 shrink-0 items-center gap-3 border-b border-night-700 bg-night-900/95 px-3">
              <Link
                to={`/app/c/${cid}`}
                className="flex items-center gap-2 text-vellum-300 hover:text-vellum-50"
                title="Retour à la campagne"
              >
                <ChevronLeft className="h-4 w-4" />
                <LogoMark className="h-6 w-6" />
              </Link>
              <div className="min-w-0">
                <p className="truncate font-display text-[15px] leading-tight text-vellum-50">
                  {campaign.name}
                </p>
                <p className="truncate font-mono text-[10px] text-vellum-400">
                  {campaign.status === 'live'
                    ? campaign.session.title || 'Partie en cours'
                    : 'Préparation — invisible des joueurs'}
                </p>
              </div>
              <div className="mx-auto hidden min-w-0 items-center gap-2 md:flex">
                {scene && (
                  <span className="truncate font-display text-sm text-vellum-200 italic">{scene.name}</span>
                )}
                {isGM && scene && sceneId !== state.activeSceneId && (
                  <>
                    <Badge tone="lapis">
                      Aperçu MJ{activeName ? ` · joueurs sur « ${activeName} »` : ''}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() =>
                        setActiveScene(cid, scene.id)
                          .then(() => toast.success(`Les joueurs voient « ${scene.name} ».`))
                          .catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      Montrer aux joueurs
                    </Button>
                  </>
                )}
              </div>
              <div className="ml-auto flex items-center gap-3">
                {scene && (
                  <button
                    type="button"
                    aria-pressed={view3d}
                    onClick={() => {
                      setView3d((v) => !v);
                      setTool('select');
                    }}
                    className={cn(
                      'cut-sm flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider',
                      view3d
                        ? 'bg-ochre-400/15 text-ochre-400 shadow-[inset_0_0_0_1px_var(--color-ochre-400)]'
                        : 'text-vellum-300 shadow-[inset_0_0_0_1px_var(--color-night-600)] hover:text-vellum-50',
                    )}
                    title={view3d ? 'Revenir à la carte 2D' : 'Vue 3D inclinée (figurines, décor)'}
                    aria-label="Vue 3D"
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Vue 3D</span>
                  </button>
                )}
                <SoundControl />
                <div className="hidden -space-x-1.5 sm:flex" title="Présents">
                  {online.map((p) => (
                    <Avatar
                      key={p.uid}
                      name={p.name}
                      src={nameOf.get(p.uid)?.photoURL}
                      color={p.color}
                      size={26}
                    />
                  ))}
                </div>
                {isGM &&
                  (campaign.status === 'live' ? (
                    <Button
                      size="sm"
                      variant="danger"
                      icon={<Square className="h-3.5 w-3.5" />}
                      onClick={() => setEnding(true)}
                    >
                      Terminer
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<Play className="h-3.5 w-3.5" />}
                      onClick={() =>
                        startSession(cid, campaign.session)
                          .then(() => toast.success('La partie est lancée ! Les joueurs entrent à la table.'))
                          .catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      Lancer la partie
                    </Button>
                  ))}
                <button
                  type="button"
                  onClick={() => setSidebarOpen((o) => !o)}
                  className="hidden p-1.5 text-vellum-300 hover:text-vellum-50 md:block"
                  aria-label={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
                >
                  {sidebarOpen ? (
                    <PanelRightClose className="h-5 w-5" />
                  ) : (
                    <PanelRightOpen className="h-5 w-5" />
                  )}
                </button>
              </div>
            </header>

            <div className="relative flex min-h-0 flex-1">
              {!view3d && !mobile && <Toolbar />}
              <div className="relative min-w-0 flex-1 overflow-hidden">
                <BoardCanvas
                  callbacks={callbacks}
                  onEngine={setEngine}
                  onDropAsset={isGM ? onDropAsset : undefined}
                  onDropActor={isGM ? onDropActor : undefined}
                />
                {view3d && scene && (
                  <Suspense
                    fallback={
                      <div className="label-mono absolute inset-0 flex items-center justify-center bg-night-950 text-vellum-400">
                        Mise en place de la vue 3D…
                      </div>
                    }
                  >
                    <TableView3D />
                  </Suspense>
                )}

                {system &&
                  openSheets.map((id, i) => {
                    const a = actorsById.get(id);
                    if (!a) return null;
                    return (
                      <SheetWindow
                        key={id}
                        actor={a}
                        system={system}
                        index={i}
                        z={40 + i}
                        onFocus={() => openSheet(id)}
                        onClose={() => setOpenSheets((list) => list.filter((x) => x !== id))}
                      />
                    );
                  })}

                {!scene && engine && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="panel panel-ornate pointer-events-auto flex max-w-md flex-col items-center gap-3 p-8 text-center [--cut:22px]">
                      <p className="label-mono text-wax-400">{isGM ? 'Aucune scène' : 'Patience…'}</p>
                      <h2 className="text-3xl text-vellum-50">
                        {isGM ? 'Déroule ta première carte' : 'Le MJ prépare la scène'}
                      </h2>
                      <p className="text-sm text-vellum-400">
                        {isGM
                          ? 'Crée une scène depuis une image de ta bibliothèque, puis ajuste la grille.'
                          : 'La carte apparaîtra dès que le MJ la montrera.'}
                      </p>
                      {isGM && (
                        <Button
                          variant="primary"
                          icon={<MapIcon className="h-4 w-4" />}
                          onClick={() => {
                            setTab('scenes');
                            setSidebarOpen(true);
                          }}
                        >
                          Créer une scène
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {scene && <Hotbar />}
                {isGM && scene && !view3d && <VisionEditor />}
                {isGM && scene && !view3d && <RegionEditor />}
                {blind && (
                  <div className="pointer-events-none absolute top-4 left-1/2 z-10 -translate-x-1/2">
                    <p className="cut-sm border-l-2 border-ochre-400 bg-night-900/90 px-4 py-2 text-sm text-vellum-200">
                      Brouillard : aucun de tes jetons ne voit ici. Attends que le MJ t’en confie un.
                    </p>
                  </div>
                )}

                <ShowcaseOverlay cid={cid} showcase={state.showcase} isGM={isGM} />

                {selected && (isGM || selected.ownerIds.includes(uid) || selected.showName) && (
                  <div
                    className={cn(
                      'absolute flex flex-col',
                      mobile ? 'inset-x-2 bottom-2 z-20 max-h-[60%]' : 'top-3 right-3 bottom-3',
                    )}
                  >
                    <TokenInspector token={selected} onClose={() => ctx.setSelectedId(null)} />
                  </div>
                )}
              </div>

              {sidebarOpen && (
                <aside
                  className={cn(
                    'z-30 flex flex-col border-night-700 bg-night-900',
                    mobile
                      ? 'absolute inset-0 w-full'
                      : 'absolute inset-y-0 right-0 w-[min(22rem,100vw)] border-l md:static md:z-auto',
                  )}
                >
                  <nav className="flex shrink-0 border-b border-night-700">
                    {tabs
                      .filter(([, , , show]) => show)
                      .map(([key, label, icon]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTab(key)}
                          aria-label={label}
                          title={label}
                          className={cn(
                            'flex items-center justify-center gap-1.5 px-2 py-3 text-xs transition-colors',
                            tab === key
                              ? 'flex-[2] text-vellum-50 shadow-[inset_0_-2px_0_var(--color-wax-400)]'
                              : 'flex-1 text-vellum-400 hover:text-vellum-100',
                          )}
                        >
                          {icon}
                          {tab === key && <span className="truncate">{label}</span>}
                        </button>
                      ))}
                  </nav>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {tab === 'chat' && <ChatPanel />}
                    {tab === 'sheets' && (
                      <CharactersPanel actors={actors} system={system} onOpen={openSheet} />
                    )}
                    {tab === 'journal' && <JournalPanel />}
                    {tab === 'combat' && <CombatPanel />}
                    {tab === 'tools' && <ToolsPanel />}
                    {tab === 'scenes' && isGM && <ScenesPanel />}
                    {tab === 'tokens' && isGM && (
                      <TokensPanel placement={placement} setPlacement={setPlacement} />
                    )}
                    {tab === 'audio' && isGM && <AudioPanel />}
                    {tab === 'players' && <PlayersPanel />}
                  </div>
                </aside>
              )}
            </div>
            {mobile && (
              <nav
                aria-label="Navigation de la table"
                className="flex h-14 shrink-0 border-t border-night-700 bg-night-900 pb-[env(safe-area-inset-bottom)]"
              >
                {(
                  [
                    ['map', 'Carte', <MapIcon key="m" className="h-5 w-5" />],
                    ...tabs
                      .filter(([key, , , show]) => show && MOBILE_TABS.includes(key))
                      .map(([key, label, icon]) => [key, label, icon] as const),
                  ] as Array<readonly [SidebarTab | 'map', string, ReactNode]>
                ).map(([key, label, icon]) => {
                  const active = key === 'map' ? !sidebarOpen : sidebarOpen && tab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        if (key === 'map') {
                          if (!sidebarOpen) engine?.fitScene();
                          setSidebarOpen(false);
                          return;
                        }
                        setTab(key);
                        setSidebarOpen(true);
                      }}
                      className={cn(
                        'flex flex-1 flex-col items-center justify-center gap-0.5 font-mono text-[10px] uppercase tracking-wider',
                        active
                          ? 'text-vellum-50 shadow-[inset_0_2px_0_var(--color-wax-400)]'
                          : 'text-vellum-400',
                      )}
                    >
                      {icon}
                      {label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
          <ConfirmDialog
            open={ending}
            onOpenChange={setEnding}
            title="Terminer la session ?"
            description="Les joueurs retournent en salle d’attente jusqu’au prochain lancement."
            confirmLabel="Terminer la session"
            danger
            onConfirm={async () => {
              try {
                await endSession(cid);
                toast.success('Session terminée.');
              } catch (e) {
                toast.error(errorMessage(e));
              }
            }}
          />
        </AutomationProvider>
      </SoundProvider>
    </TableContext.Provider>
  );
}
