import { type LocalMix, nextTrackIndex } from '@onlineboard/engine';
import type { Playlist, SoundChannel, WithId } from '@onlineboard/shared';
import { onValue, ref } from 'firebase/database';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errors';
import { rtdb } from '@/lib/firebase';
import { playTrack, stopChannel, subscribePlaylists, subscribeSound } from './api';
import { SoundPlayer } from './SoundPlayer';

interface SoundValue {
  player: SoundPlayer;
  channels: WithId<SoundChannel>[];
  playlists: WithId<Playlist>[];
  mix: LocalMix;
  setMix: (m: LocalMix) => void;
  blocked: boolean;
  unlock: () => void;
}

const Ctx = createContext<SoundValue | null>(null);

export function useSound(): SoundValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSound hors de SoundProvider');
  return v;
}

/** Abonne la table aux canaux audio et les joue localement. Le MJ enchaine les pistes. */
export function SoundProvider({ cid, isGM, children }: { cid: string; isGM: boolean; children: ReactNode }) {
  const [player] = useState(() => new SoundPlayer());
  const [channels, setChannels] = useState<WithId<SoundChannel>[]>([]);
  const [playlists, setPlaylists] = useState<WithId<Playlist>[]>([]);
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;

  useEffect(() => {
    // Acces de test (emulateurs uniquement)
    if (import.meta.env.VITE_USE_EMULATORS === 'true')
      (window as unknown as { __sound: SoundPlayer }).__sound = player;
    player.start();
    return () => player.stop();
  }, [player]);

  useEffect(
    () =>
      onValue(
        ref(rtdb, '.info/serverTimeOffset'),
        (s) => {
          player.serverOffset = Number(s.val()) || 0;
        },
        () => undefined,
      ),
    [player],
  );

  useEffect(() => subscribeSound(cid, setChannels, () => setChannels([])), [cid]);
  useEffect(() => {
    if (!isGM) return;
    return subscribePlaylists(cid, setPlaylists, (e) => toast.error(errorMessage(e)));
  }, [cid, isGM]);

  useEffect(() => player.sync(channels), [player, channels]);

  // Fin de piste : le MJ supprime les effets et enchaine la playlist (une seule fois par demarrage).
  useEffect(() => {
    if (!isGM) {
      player.onEnded = undefined;
      return;
    }
    player.onEnded = (ch) => {
      const done = () => stopChannel(cid, ch.id).catch(() => undefined);
      if (ch.kind === 'sfx' || !ch.playlistId) return void done();
      const pl = playlistsRef.current.find((p) => p.id === ch.playlistId);
      if (!pl) return void done();
      const idx = pl.tracks.findIndex((t) => t.id === ch.trackId);
      const next = nextTrackIndex(pl.mode, pl.tracks.length, Math.max(0, idx));
      const track = next === null ? null : pl.tracks[next];
      if (!track) return void done();
      playTrack(cid, pl.id, pl, track).catch(() => undefined);
    };
  }, [cid, isGM, player]);

  // Premier geste de l'utilisateur : on relance la lecture bloquee par le navigateur.
  useEffect(() => {
    const onGesture = () => {
      if (player.blocked) player.unlock();
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }, [player]);

  const snap = useSyncExternalStore(
    (fn) => player.subscribe(fn),
    () => `${player.blocked}|${JSON.stringify(player.mix)}`,
  );
  const [blockedStr] = snap.split('|');

  const value: SoundValue = {
    player,
    channels,
    playlists,
    mix: player.mix,
    setMix: (m) => player.setMix(m),
    blocked: blockedStr === 'true',
    unlock: () => player.unlock(),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
