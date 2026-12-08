import { type RollResult, roll as rollDice } from '@onlineboard/engine';
import {
  type ChatMessage,
  type ChatRoll,
  DEFAULT_GRID,
  type Drawing,
  type ForcedView,
  type Scene,
  type TableState,
  type Token,
  type WithId,
} from '@onlineboard/shared';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { copyRegions, purgeRegions } from '@/features/automation/api';
import { copyVision, purgeVision } from '@/features/vision/api';
import { db } from '@/lib/firebase';

type Unsub = () => void;
type OnError = (e: Error) => void;

const scenesCol = (cid: string) => collection(db, 'campaigns', cid, 'scenes');
const sceneRef = (cid: string, sid: string) => doc(db, 'campaigns', cid, 'scenes', sid);
const tokensCol = (cid: string, sid: string) => collection(db, 'campaigns', cid, 'scenes', sid, 'tokens');
const drawingsCol = (cid: string, sid: string) => collection(db, 'campaigns', cid, 'scenes', sid, 'drawings');
const chatCol = (cid: string) => collection(db, 'campaigns', cid, 'chat');
const stateRef = (cid: string) => doc(db, 'campaigns', cid, 'state', 'live');

const withIds = <T>(snap: { docs: Array<{ id: string; data: (o?: object) => unknown }> }) =>
  snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as T) })) as WithId<T>[];

// ======================= Etat de table =======================

export function subscribeTableState(cid: string, cb: (s: TableState) => void, onError: OnError): Unsub {
  return onSnapshot(
    stateRef(cid),
    (snap) => {
      const d = (snap.data() ?? {}) as Partial<TableState>;
      // Champs absents (document cree par un merge partiel) : null plutot qu'undefined
      cb({
        activeSceneId: d.activeSceneId ?? null,
        forcedView: d.forcedView ?? null,
        showcase: d.showcase ?? null,
      });
    },
    onError,
  );
}

export async function setActiveScene(cid: string, sceneId: string | null): Promise<void> {
  await setDoc(stateRef(cid), { activeSceneId: sceneId }, { merge: true });
}

export async function forceView(cid: string, view: Omit<ForcedView, 'nonce'>): Promise<void> {
  await setDoc(stateRef(cid), { forcedView: { ...view, nonce: Date.now() } }, { merge: true });
}

// ======================= Scenes =======================

export function subscribeScenes(cid: string, cb: (list: WithId<Scene>[]) => void, onError: OnError): Unsub {
  return onSnapshot(
    scenesCol(cid),
    (snap) => cb(withIds<Scene>(snap).sort((a, b) => a.sortKey - b.sortKey)),
    onError,
  );
}

export function subscribeScene(
  cid: string,
  sid: string,
  cb: (s: WithId<Scene> | null) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    sceneRef(cid, sid),
    (snap) =>
      cb(snap.exists() ? { id: snap.id, ...(snap.data({ serverTimestamps: 'estimate' }) as Scene) } : null),
    onError,
  );
}

export interface NewSceneInput {
  name: string;
  background: Scene['background'];
  width: number;
  height: number;
}

export async function createScene(cid: string, input: NewSceneInput): Promise<string> {
  const ref = doc(scenesCol(cid));
  await setDoc(ref, {
    name: input.name.trim().slice(0, 80) || 'Nouvelle scène',
    background: input.background,
    width: Math.round(input.width),
    height: Math.round(input.height),
    bgColor: '#18231f',
    grid: { ...DEFAULT_GRID },
    playersCanDraw: false,
    sortKey: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export type ScenePatch = Partial<
  Pick<
    Scene,
    | 'name'
    | 'background'
    | 'width'
    | 'height'
    | 'bgColor'
    | 'grid'
    | 'playersCanDraw'
    | 'vision'
    | 'decor'
    | 'sortKey'
  >
>;

export function updateScene(cid: string, sid: string, patch: ScenePatch): Promise<void> {
  return updateDoc(sceneRef(cid, sid), { ...patch, updatedAt: serverTimestamp() });
}

async function deleteAll(col: ReturnType<typeof collection>): Promise<void> {
  const snap = await getDocs(col);
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
}

export async function deleteScene(cid: string, sid: string): Promise<void> {
  await deleteAll(tokensCol(cid, sid));
  await deleteAll(drawingsCol(cid, sid));
  await purgeVision(cid, sid);
  await purgeRegions(cid, sid);
  await deleteDoc(sceneRef(cid, sid));
}

export async function duplicateScene(cid: string, scene: WithId<Scene>): Promise<string> {
  const ref = doc(scenesCol(cid));
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = scene;
  await setDoc(ref, {
    ...rest,
    name: `${scene.name} (copie)`.slice(0, 80),
    sortKey: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const tokens = await getDocs(tokensCol(cid, scene.id));
  for (let i = 0; i < tokens.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const t of tokens.docs.slice(i, i + 400)) {
      batch.set(doc(tokensCol(cid, ref.id)), {
        ...t.data(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
  await copyVision(cid, scene.id, ref.id);
  await copyRegions(cid, scene.id, ref.id);
  return ref.id;
}

/** Nettoyage complet des donnees de table (suppression de campagne). */
export async function purgeTable(cid: string): Promise<void> {
  const scenes = await getDocs(scenesCol(cid));
  for (const s of scenes.docs) await deleteScene(cid, s.id);
  await deleteAll(chatCol(cid));
  await deleteDoc(stateRef(cid)).catch(() => {});
}

// ======================= Jetons =======================

export function subscribeTokens(
  cid: string,
  sid: string,
  isGM: boolean,
  cb: (list: WithId<Token>[]) => void,
  onError: OnError,
): Unsub {
  const q = isGM ? tokensCol(cid, sid) : query(tokensCol(cid, sid), where('hidden', '==', false));
  return onSnapshot(
    q,
    (snap) =>
      cb(
        withIds<Token>(snap).sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0)),
      ),
    onError,
  );
}

export type NewTokenInput = Pick<Token, 'name' | 'imageUrl' | 'assetId' | 'x' | 'y'> & Partial<Token>;

export async function createToken(cid: string, sid: string, input: NewTokenInput): Promise<string> {
  const ref = doc(tokensCol(cid, sid));
  await setDoc(ref, {
    name: input.name.slice(0, 80),
    imageUrl: input.imageUrl,
    assetId: input.assetId,
    x: input.x,
    y: input.y,
    size: input.size ?? 1,
    rotation: 0,
    layer: input.layer ?? 'token',
    hidden: input.hidden ?? false,
    locked: false,
    ownerIds: input.ownerIds ?? [],
    color: input.color ?? '#dc4f2f',
    showName: input.showName ?? true,
    bar: input.bar ?? null,
    conditions: [],
    actorId: input.actorId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export type TokenPatch = Partial<Omit<Token, 'createdAt' | 'updatedAt'>>;

export function updateToken(cid: string, sid: string, tid: string, patch: TokenPatch): Promise<void> {
  return updateDoc(doc(tokensCol(cid, sid), tid), { ...patch, updatedAt: serverTimestamp() });
}

export function deleteToken(cid: string, sid: string, tid: string): Promise<void> {
  return deleteDoc(doc(tokensCol(cid, sid), tid));
}

// ======================= Dessins =======================

export function subscribeDrawings(
  cid: string,
  sid: string,
  cb: (list: WithId<Drawing>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    drawingsCol(cid, sid),
    (snap) =>
      cb(
        withIds<Drawing>(snap).sort(
          (a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0),
        ),
      ),
    onError,
  );
}

export function addDrawing(
  cid: string,
  sid: string,
  uid: string,
  points: number[],
  color: string,
  width: number,
) {
  return addDoc(drawingsCol(cid, sid), {
    kind: 'free',
    points: points.slice(0, 4000),
    color,
    width: Math.min(64, Math.round(width * 10) / 10),
    authorId: uid,
    createdAt: serverTimestamp(),
  });
}

export async function clearDrawings(cid: string, sid: string, drawings: WithId<Drawing>[]): Promise<void> {
  for (let i = 0; i < drawings.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of drawings.slice(i, i + 400)) batch.delete(doc(drawingsCol(cid, sid), d.id));
    await batch.commit();
  }
}

// ======================= Chat & jets =======================

export const CHAT_PAGE = 150;

export function subscribeChat(
  cid: string,
  uid: string,
  isGM: boolean,
  cb: (list: WithId<ChatMessage>[]) => void,
  onError: OnError,
): Unsub {
  const base = chatCol(cid);
  const q = isGM
    ? query(base, orderBy('createdAt', 'desc'), limit(CHAT_PAGE))
    : query(
        base,
        where('visibleTo', 'array-contains-any', ['*', uid]),
        orderBy('createdAt', 'desc'),
        limit(CHAT_PAGE),
      );
  return onSnapshot(q, (snap) => cb(withIds<ChatMessage>(snap).reverse()), onError);
}

export interface Author {
  uid: string;
  name: string;
  color: string;
}

export interface Audience {
  /** ['*'] public, sinon uid des destinataires (l'auteur est ajoute automatiquement). */
  visibleTo: string[];
  whisperNames: string[];
}

export const PUBLIC: Audience = { visibleTo: ['*'], whisperNames: [] };

function normalizeAudience(author: Author, a: Audience): Audience {
  if (a.visibleTo.includes('*')) return PUBLIC;
  return { visibleTo: [...new Set([author.uid, ...a.visibleTo])], whisperNames: a.whisperNames };
}

export function sendText(cid: string, author: Author, text: string, audience: Audience = PUBLIC) {
  const a = normalizeAudience(author, audience);
  return addDoc(chatCol(cid), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'text',
    text: text.slice(0, 2000),
    roll: null,
    visibleTo: a.visibleTo,
    whisperNames: a.whisperNames,
    createdAt: serverTimestamp(),
  });
}

/** Serialisation compacte d'un resultat de jet pour le chat. */
export function toChatRoll(r: RollResult): ChatRoll {
  return {
    expression: r.expression,
    total: r.total,
    breakdown: r.breakdown.slice(0, 1500),
    crit: r.crit,
    groups: r.groups.slice(0, 20).map((g) => ({
      notation: g.notation,
      sides: g.sides,
      pool: g.isPool,
      dice: g.dice.slice(0, 100).map((d) => {
        let f = '';
        if (d.discarded) f += 'd';
        if (d.exploded) f += 'x';
        if (d.success) f += 's';
        if (d.failure) f += 'f';
        if (d.crit === 'success') f += 'c';
        if (d.crit === 'failure') f += 'k';
        return f ? { v: d.value, f } : { v: d.value };
      }),
    })),
  };
}

/** Lance les des localement puis publie le resultat. Leve une DiceError si l'expression est invalide. */
export async function sendRoll(
  cid: string,
  author: Author,
  expression: string,
  label: string,
  audience: Audience = PUBLIC,
  context?: Record<string, unknown>,
): Promise<RollResult> {
  const result = rollDice(expression, { context });
  const a = normalizeAudience(author, audience);
  await addDoc(chatCol(cid), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'roll',
    text: label.slice(0, 200),
    roll: toChatRoll(result),
    visibleTo: a.visibleTo,
    whisperNames: a.whisperNames,
    createdAt: serverTimestamp(),
  });
  return result;
}

export function sendSystem(cid: string, author: Author, text: string) {
  return addDoc(chatCol(cid), {
    authorId: author.uid,
    authorName: author.name,
    color: author.color,
    kind: 'system',
    text: text.slice(0, 2000),
    roll: null,
    visibleTo: ['*'],
    whisperNames: [],
    createdAt: serverTimestamp(),
  });
}

export function deleteMessage(cid: string, mid: string) {
  return deleteDoc(doc(chatCol(cid), mid));
}
