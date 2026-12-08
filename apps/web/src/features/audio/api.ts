import { loopsNatively } from '@onlineboard/engine';
import type { AudioTrack, Playlist, PlaylistMode, SoundChannel, WithId } from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

type Unsub = () => void;
type OnError = (e: Error) => void;

const playlistsCol = (cid: string) => collection(db, 'campaigns', cid, 'playlists');
const soundCol = (cid: string) => collection(db, 'campaigns', cid, 'sound');

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Horodatage Firestore (ou estimation locale) en millisecondes. */
export function tsMillis(v: unknown): number {
  if (v && typeof v === 'object' && 'toMillis' in v && typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return Date.now();
}

// ======================= Playlists (MJ) =======================

export function subscribePlaylists(
  cid: string,
  cb: (l: WithId<Playlist>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    playlistsCol(cid),
    (snap) =>
      cb(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Playlist) }))
          .sort((a, b) => a.sortKey - b.sortKey),
      ),
    onError,
  );
}

export async function createPlaylist(cid: string, name: string, mode: PlaylistMode): Promise<string> {
  const ref = doc(playlistsCol(cid));
  await setDoc(ref, {
    name: name.trim().slice(0, 80) || 'Playlist',
    mode,
    tracks: [],
    volume: mode === 'sfx' ? 1 : 0.6,
    sortKey: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export type PlaylistPatch = Partial<Pick<Playlist, 'name' | 'mode' | 'tracks' | 'volume'>>;

export function updatePlaylist(cid: string, pid: string, patch: PlaylistPatch) {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 80) || 'Playlist';
  if (patch.mode !== undefined) clean.mode = patch.mode;
  if (patch.volume !== undefined) clean.volume = clamp01(patch.volume);
  if (patch.tracks !== undefined)
    clean.tracks = patch.tracks.slice(0, 200).map((t) => ({
      id: t.id,
      assetId: t.assetId,
      name: t.name.slice(0, 120),
      url: t.url,
      volume: clamp01(t.volume),
      duration: t.duration,
    }));
  return updateDoc(doc(playlistsCol(cid), pid), clean);
}

export async function deletePlaylist(cid: string, pid: string) {
  await deleteDoc(doc(soundCol(cid), pid)).catch(() => undefined);
  await deleteDoc(doc(playlistsCol(cid), pid));
}

export function newTrackId(): string {
  return Math.random().toString(36).slice(2, 10);
}

// ======================= Canaux en cours (toute la table) =======================

export function subscribeSound(
  cid: string,
  cb: (l: WithId<SoundChannel>[]) => void,
  onError: OnError,
): Unsub {
  return onSnapshot(
    soundCol(cid),
    (snap) =>
      cb(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as SoundChannel) }))),
    onError,
  );
}

/** Lance une piste d'une playlist (remplace ce que joue la playlist). */
export function playTrack(cid: string, pid: string, pl: Playlist, track: AudioTrack) {
  const sfx = pl.mode === 'sfx';
  const ref = sfx ? doc(soundCol(cid)) : doc(soundCol(cid), pid);
  return setDoc(ref, {
    kind: sfx ? 'sfx' : 'music',
    playlistId: pid,
    trackId: track.id,
    name: track.name.slice(0, 120),
    url: track.url,
    loop: !sfx && loopsNatively(pl.mode, pl.tracks.length),
    volume: clamp01(track.volume * pl.volume),
    playing: true,
    startedAt: serverTimestamp(),
    offset: 0,
    duration: track.duration,
    updatedAt: serverTimestamp(),
  });
}

/** Effet ponctuel hors playlist (declencheurs, scripts). */
export function playSfx(
  cid: string,
  s: { name: string; url: string; volume?: number; duration?: number | null },
) {
  return setDoc(doc(soundCol(cid)), {
    kind: 'sfx',
    playlistId: null,
    trackId: null,
    name: s.name.slice(0, 120),
    url: s.url,
    loop: false,
    volume: clamp01(s.volume ?? 1),
    playing: true,
    startedAt: serverTimestamp(),
    offset: 0,
    duration: s.duration ?? null,
    updatedAt: serverTimestamp(),
  });
}

export function pauseChannel(cid: string, chid: string, position: number) {
  return updateDoc(doc(soundCol(cid), chid), {
    playing: false,
    offset: Math.max(0, position),
    updatedAt: serverTimestamp(),
  });
}

export function resumeChannel(cid: string, chid: string) {
  return updateDoc(doc(soundCol(cid), chid), {
    playing: true,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function setChannelVolume(cid: string, chid: string, volume: number) {
  return updateDoc(doc(soundCol(cid), chid), { volume: clamp01(volume), updatedAt: serverTimestamp() });
}

export function stopChannel(cid: string, chid: string) {
  return deleteDoc(doc(soundCol(cid), chid));
}

export async function stopAll(cid: string) {
  const snap = await getDocs(soundCol(cid));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

export async function purgeAudio(cid: string) {
  for (const col of [soundCol(cid), playlistsCol(cid)]) {
    const snap = await getDocs(col);
    for (const d of snap.docs) await deleteDoc(d.ref);
  }
}
