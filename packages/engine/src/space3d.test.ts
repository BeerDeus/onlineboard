import { describe, expect, it } from 'vitest';
import {
  footprintScale,
  frameDistance,
  isClick,
  orbitPosition,
  sceneToWorld,
  snapElevation,
  worldToScene,
} from './space3d';

describe('space3d', () => {
  it('convertit scene <-> monde en cases', () => {
    expect(sceneToWorld(175, 105, 70, 2)).toEqual({ x: 2.5, y: 2, z: 1.5 });
    expect(worldToScene({ x: 2.5, z: 1.5 }, 70)).toEqual({ x: 175, y: 105 });
    expect(sceneToWorld(10, 10, 0)).toEqual({ x: 10, y: 0, z: 10 });
  });

  it('arrondit et borne l altitude', () => {
    expect(snapElevation(1.26)).toBe(1.5);
    expect(snapElevation(0.2)).toBe(0);
    expect(snapElevation(-0.2)).toBe(0);
    expect(snapElevation(500)).toBe(100);
    expect(snapElevation(Number.NaN)).toBe(0);
  });

  it('echelle d emprise', () => {
    expect(footprintScale(2, 4, 20)).toBe(5);
    expect(footprintScale(0, 0, 3)).toBe(1);
  });

  it('camera en orbite', () => {
    const top = orbitPosition({ x: 5, y: 0, z: 5 }, 10, 0);
    expect(top.y).toBeCloseTo(10);
    expect(top.x).toBeCloseTo(5);
    const side = orbitPosition({ x: 0, y: 0, z: 0 }, 10, Math.PI / 2, 0);
    expect(side.z).toBeCloseTo(10);
    expect(side.y).toBeCloseTo(0);
    expect(frameDistance(20, 45)).toBeGreaterThan(20);
  });

  it('distingue clic et glisser', () => {
    expect(isClick(2, 3)).toBe(true);
    expect(isClick(8, 0)).toBe(false);
  });
});
