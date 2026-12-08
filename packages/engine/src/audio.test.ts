import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MIX,
  loopsNatively,
  mixVolume,
  needsResync,
  nextTrackIndex,
  playbackPosition,
} from './audio';

describe('playbackPosition', () => {
  const base = { playing: true, startedAtMs: 10_000, offset: 5, loop: false };
  it('avance avec le temps serveur', () => {
    expect(playbackPosition(base, 12_500, 60)).toEqual({ position: 7.5, ended: false });
  });
  it('en pause, reste sur offset', () => {
    expect(playbackPosition({ ...base, playing: false }, 99_000, 60).position).toBe(5);
  });
  it('termine une piste non bouclee', () => {
    expect(playbackPosition(base, 80_000, 60)).toEqual({ position: 60, ended: true });
  });
  it('boucle', () => {
    expect(playbackPosition({ ...base, loop: true }, 80_000, 60).position).toBeCloseTo(15);
  });
  it('duree inconnue : jamais terminee', () => {
    expect(playbackPosition(base, 900_000, null).ended).toBe(false);
  });
  it('horloge en avance du serveur : pas de position negative', () => {
    expect(playbackPosition({ ...base, offset: 0 }, 9_000, 60).position).toBe(0);
  });
});

describe('nextTrackIndex', () => {
  it('sequence s’arrete a la fin', () => {
    expect(nextTrackIndex('sequence', 3, 1)).toBe(2);
    expect(nextTrackIndex('sequence', 3, 2)).toBeNull();
  });
  it('loop revient au debut', () => {
    expect(nextTrackIndex('loop', 3, 2)).toBe(0);
  });
  it('shuffle ne rejoue pas la meme piste', () => {
    for (const r of [0, 0.3, 0.6, 0.99]) expect(nextTrackIndex('shuffle', 4, 2, () => r)).not.toBe(2);
    expect(nextTrackIndex('shuffle', 1, 0)).toBe(0);
  });
  it('sfx et playlist vide', () => {
    expect(nextTrackIndex('sfx', 3, 0)).toBeNull();
    expect(nextTrackIndex('loop', 0, 0)).toBeNull();
  });
  it('boucle native', () => {
    expect(loopsNatively('loop', 1)).toBe(true);
    expect(loopsNatively('loop', 2)).toBe(false);
    expect(loopsNatively('sequence', 1)).toBe(false);
  });
});

describe('mix', () => {
  it('multiplie les volumes et respecte la sourdine', () => {
    expect(mixVolume(0.5, 'music', { ...DEFAULT_MIX, master: 0.5 })).toBeCloseTo(0.25);
    expect(mixVolume(1, 'sfx', { ...DEFAULT_MIX, sfx: 0.2, master: 1 })).toBeCloseTo(0.2);
    expect(mixVolume(1, 'music', { ...DEFAULT_MIX, muted: true })).toBe(0);
    expect(mixVolume(3, 'music', { master: 1, music: 1, sfx: 1, muted: false })).toBe(1);
  });
  it('recalage tolerant au rebouclage', () => {
    expect(needsResync(10, 10.3, 60, false)).toBe(false);
    expect(needsResync(10, 12, 60, false)).toBe(true);
    expect(needsResync(59.8, 0.1, 60, true)).toBe(false);
  });
});
