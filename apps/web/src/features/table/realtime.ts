import type { RealtimeSecret } from '@onlineboard/shared';
import {
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp as rtdbNow,
  set,
} from 'firebase/database';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, rtdb } from '@/lib/firebase';

/**
 * Acces aux canaux temps reel (Realtime Database).
 * Chaque campagne a une cle secrete stockee dans Firestore (lisible par les membres seulement).
 * Un membre "s'enregistre" en ecrivant cette cle sous members/{cid}/{uid} ; les regles RTDB
 * comparent les deux. Le proprietaire change la cle quand il exclut quelqu'un.
 */

const secretRef = (cid: string) => doc(db, 'campaigns', cid, 'secrets', 'rtdb');

function randomKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Le proprietaire cree (ou remplace) la cle de la campagne. */
export async function writeRealtimeKey(cid: string, ownerUid: string, rotate = false): Promise<string> {
  const ownerNode = ref(rtdb, `owners/${cid}`);
  const owner = await get(ownerNode).catch(() => null);
  if (!owner?.exists()) await set(ownerNode, ownerUid);
  if (!rotate) {
    const existing = await getDoc(secretRef(cid)).catch(() => null);
    const key = (existing?.data() as RealtimeSecret | undefined)?.key;
    if (key) {
      await set(ref(rtdb, `rtdbKeys/${cid}`), key);
      return key;
    }
  }
  const key = randomKey();
  await set(ref(rtdb, `rtdbKeys/${cid}`), key);
  await setDoc(secretRef(cid), { key });
  return key;
}

/**
 * Enregistre l'utilisateur sur les canaux temps reel et suit les rotations de cle.
 * `onReady(true)` quand l'acces est ouvert, `false` si la cle n'existe pas encore.
 */
export function joinRealtime(
  cid: string,
  uid: string,
  isOwner: boolean,
  onReady: (ready: boolean) => void,
): () => void {
  let cancelled = false;
  let lastKey: string | null = null;
  const unsub = onSnapshot(
    secretRef(cid),
    async (snap) => {
      let key = (snap.data() as RealtimeSecret | undefined)?.key ?? null;
      try {
        if (!key && isOwner) key = await writeRealtimeKey(cid, uid);
        if (!key) {
          onReady(false);
          return;
        }
        if (key === lastKey) return;
        lastKey = key;
        await set(ref(rtdb, `members/${cid}/${uid}`), key);
        if (!cancelled) onReady(true);
      } catch (e) {
        console.warn('[realtime] enregistrement impossible', e);
        if (!cancelled) onReady(false);
      }
    },
    () => onReady(false),
  );
  return () => {
    cancelled = true;
    unsub();
  };
}

// ---------- Presence ----------

export interface PresenceEntry {
  uid: string;
  name: string;
  color: string;
  sceneId: string | null;
}

export function announcePresence(cid: string, uid: string, data: Omit<PresenceEntry, 'uid'>): () => void {
  const node = ref(rtdb, `live/${cid}/presence/${uid}`);
  void onDisconnect(node).remove();
  void set(node, { ...data, at: rtdbNow() }).catch(() => {});
  return () => void remove(node).catch(() => {});
}

export function subscribePresence(cid: string, cb: (list: PresenceEntry[]) => void): () => void {
  return onValue(
    ref(rtdb, `live/${cid}/presence`),
    (snap) => {
      const val = (snap.val() ?? {}) as Record<string, Omit<PresenceEntry, 'uid'>>;
      cb(Object.entries(val).map(([uid, v]) => ({ uid, ...v })));
    },
    () => cb([]),
  );
}

// ---------- Curseurs ----------

export interface CursorEntry {
  x: number;
  y: number;
  mx?: number;
  my?: number;
}

export function cursorWriter(cid: string, sceneId: string, uid: string) {
  const node = ref(rtdb, `live/${cid}/cursors/${sceneId}/${uid}`);
  void onDisconnect(node).remove();
  let last = 0;
  let pending: CursorEntry | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    last = performance.now();
    if (pending) void set(node, pending).catch(() => {});
    else void remove(node).catch(() => {});
  };
  return {
    update(pos: CursorEntry | null) {
      pending = pos;
      const wait = 70 - (performance.now() - last);
      if (wait <= 0) flush();
      else if (!timer) timer = setTimeout(flush, wait);
    },
    dispose() {
      if (timer) clearTimeout(timer);
      void remove(node).catch(() => {});
    },
  };
}

export function subscribeCursors(
  cid: string,
  sceneId: string,
  cb: (cursors: Record<string, CursorEntry>) => void,
): () => void {
  return onValue(
    ref(rtdb, `live/${cid}/cursors/${sceneId}`),
    (snap) => cb((snap.val() ?? {}) as Record<string, CursorEntry>),
    () => cb({}),
  );
}

// ---------- Deplacements en cours ----------

export function dragWriter(cid: string, sceneId: string, uid: string) {
  let last = 0;
  return {
    move(tokenId: string, x: number, y: number) {
      const now = performance.now();
      if (now - last < 60) return;
      last = now;
      const node = ref(rtdb, `live/${cid}/drag/${sceneId}/${tokenId}`);
      void onDisconnect(node).remove();
      void set(node, { x: Math.round(x), y: Math.round(y), by: uid }).catch(() => {});
    },
    end(tokenId: string) {
      void remove(ref(rtdb, `live/${cid}/drag/${sceneId}/${tokenId}`)).catch(() => {});
    },
  };
}

export function subscribeDrags(
  cid: string,
  sceneId: string,
  cb: (drags: Record<string, { x: number; y: number; by: string }>) => void,
): () => void {
  return onValue(
    ref(rtdb, `live/${cid}/drag/${sceneId}`),
    (snap) => cb(snap.val() ?? {}),
    () => cb({}),
  );
}

// ---------- Pings ----------

export function sendPing(cid: string, sceneId: string, uid: string, x: number, y: number, color: string) {
  const node = push(ref(rtdb, `live/${cid}/pings/${sceneId}`));
  void onDisconnect(node).remove();
  void set(node, { x: Math.round(x), y: Math.round(y), by: uid, color, at: rtdbNow() }).catch(() => {});
  setTimeout(() => void remove(node).catch(() => {}), 4000);
}

export function subscribePings(
  cid: string,
  sceneId: string,
  cb: (ping: { id: string; x: number; y: number; by: string; color: string }) => void,
): () => void {
  const seen = new Set<string>();
  let first = true;
  return onValue(
    ref(rtdb, `live/${cid}/pings/${sceneId}`),
    (snap) => {
      const val = (snap.val() ?? {}) as Record<string, { x: number; y: number; by: string; color: string }>;
      for (const [id, p] of Object.entries(val)) {
        if (seen.has(id)) continue;
        seen.add(id);
        // Ignore les pings deja presents a l'ouverture
        if (!first) cb({ id, ...p });
      }
      first = false;
    },
    () => {},
  );
}
