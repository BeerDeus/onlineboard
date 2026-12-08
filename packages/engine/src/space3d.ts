/**
 * Espace 3D de la table : 1 unite = 1 case. X = droite, Z = bas de la carte, Y = altitude.
 * Logique pure (pas de three.js) pour la vue 3D / inclinee.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Pixels de scene -> monde (cases). */
export function sceneToWorld(x: number, y: number, gridSize: number, elevation = 0): Vec3 {
  const s = gridSize > 0 ? gridSize : 1;
  return { x: x / s, y: elevation, z: y / s };
}

/** Monde (cases) -> pixels de scene. */
export function worldToScene(p: { x: number; z: number }, gridSize: number): { x: number; y: number } {
  const s = gridSize > 0 ? gridSize : 1;
  return { x: p.x * s, y: p.z * s };
}

/** Altitude arrondie au demi-niveau, bornee (cases). */
export function snapElevation(h: number, step = 0.5, max = 100): number {
  if (!Number.isFinite(h)) return 0;
  const v = Math.round(h / step) * step;
  return Math.max(-max, Math.min(max, Math.abs(v) < 1e-9 ? 0 : v));
}

/** Facteur d'echelle pour qu'un objet d'emprise (largeur, profondeur) occupe `cells` cases. */
export function footprintScale(width: number, depth: number, cells: number): number {
  const m = Math.max(width, depth);
  return m > 0 ? cells / m : 1;
}

/**
 * Position de camera inclinee regardant `target`.
 * `polar` : angle depuis la verticale (0 = vue de dessus), `azimuth` : rotation autour de Y (radians).
 */
export function orbitPosition(target: Vec3, distance: number, polar: number, azimuth = 0): Vec3 {
  const s = Math.sin(polar);
  return {
    x: target.x + distance * s * Math.sin(azimuth),
    y: target.y + distance * Math.cos(polar),
    z: target.z + distance * s * Math.cos(azimuth),
  };
}

/** Distance de camera pour cadrer une zone de `span` cases avec un champ vertical `fov` (degres). */
export function frameDistance(span: number, fovDeg: number, margin = 1.15): number {
  const f = (Math.max(1, fovDeg) * Math.PI) / 360;
  return Math.max(2, ((span / 2) * margin) / Math.tan(f));
}

/** Clic ou glisser ? (deplacement du pointeur en pixels ecran) */
export function isClick(dx: number, dy: number, tolerance = 5): boolean {
  return dx * dx + dy * dy <= tolerance * tolerance;
}
