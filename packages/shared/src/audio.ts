import type { TimestampLike } from './models';

/**
 * Audio synchronise (phase 5.2).
 * - playlists/{pid} : preparation du MJ (invisible des joueurs).
 * - sound/{chid}    : canaux en cours de lecture, lus par toute la table. Un canal par playlist jouee
 *                     (id = id de la playlist) ou par effet ponctuel (id aleatoire).
 * La position de lecture se deduit de `startedAt` (heure serveur) + `offset` : chaque client se cale seul.
 */
export const PLAYLIST_MODES = ['loop', 'sequence', 'shuffle', 'sfx'] as const;
export type PlaylistMode = (typeof PLAYLIST_MODES)[number];

export const PLAYLIST_MODE_LABELS: Record<PlaylistMode, string> = {
  loop: 'Ambiance en boucle',
  sequence: 'Musique enchaînée',
  shuffle: 'Aléatoire',
  sfx: 'Effets sonores',
};

export interface AudioTrack {
  id: string;
  assetId: string | null;
  name: string;
  url: string;
  /** 0..1, multiplie le volume de la playlist. */
  volume: number;
  /** Secondes, si connue. */
  duration: number | null;
}

export interface Playlist {
  name: string;
  mode: PlaylistMode;
  tracks: AudioTrack[];
  volume: number;
  sortKey: number;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export type SoundKind = 'music' | 'sfx';

export interface SoundChannel {
  kind: SoundKind;
  playlistId: string | null;
  trackId: string | null;
  name: string;
  url: string;
  /** Boucle native (piste seule ou playlist d'une seule piste). */
  loop: boolean;
  /** Volume final envoye aux joueurs (piste x playlist), 0..1. */
  volume: number;
  playing: boolean;
  /** Heure serveur du (re)demarrage. */
  startedAt: TimestampLike;
  /** Position (s) au moment de `startedAt`. */
  offset: number;
  duration: number | null;
  updatedAt: TimestampLike;
}

export const AUDIO_LIMITS = { tracks: 200, playlists: 100 } as const;
