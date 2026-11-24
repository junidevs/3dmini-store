/**
 * Model normalisation for uploaded / Meshy AI GLBs (ADR-0029): their units, pivots and
 * orientation vary, so every model is scaled to a common stage size, centred on X/Z and stood
 * on the floor (y = 0). Pure maths over the bounding box so it is unit-tested without WebGL.
 */
export interface Box {
  min: [number, number, number];
  max: [number, number, number];
}

export interface Normalisation {
  /** Uniform scale applied to the model. */
  scale: number;
  /** Translation applied after scaling (model space → stage space). */
  offset: [number, number, number];
  /** Size of the normalised model. */
  size: [number, number, number];
}

/** Stage height of a normalised model; wide models are limited by their footprint instead. */
export const STAGE_SIZE = 1;

export function normalise(box: Box): Normalisation {
  const [minX, minY, minZ] = box.min;
  const [maxX, maxY, maxZ] = box.max;
  const sx = Math.max(1e-6, maxX - minX);
  const sy = Math.max(1e-6, maxY - minY);
  const sz = Math.max(1e-6, maxZ - minZ);
  // Height drives the scale, but a dragon with a huge wingspan must still fit the frame.
  const governing = Math.max(sy, sx * 0.8, sz * 0.8);
  const scale = STAGE_SIZE / governing;
  return {
    scale,
    offset: [(-(minX + maxX) / 2) * scale, -minY * scale, (-(minZ + maxZ) / 2) * scale],
    size: [sx * scale, sy * scale, sz * scale],
  };
}

export interface Framing {
  target: [number, number, number];
  position: [number, number, number];
  minDistance: number;
  maxDistance: number;
}

/**
 * Camera that frames the normalised model: slightly above eye level (3/4 view), distance from
 * the bounding sphere and the vertical field of view, so nothing is clipped on any aspect.
 */
export function frame(size: [number, number, number], fovDeg: number, aspect: number): Framing {
  const [w, h, d] = size;
  const radius = 0.5 * Math.hypot(w, h, d);
  const vHalf = (fovDeg * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * Math.max(0.4, aspect));
  const distance = (radius * 1.08) / Math.sin(Math.min(vHalf, hHalf));
  const targetY = h * 0.48;
  // 3/4 view, slightly above eye level.
  const len = Math.hypot(0.42, 0.22, 0.88);
  return {
    target: [0, targetY, 0],
    position: [(0.42 / len) * distance, targetY + (0.22 / len) * distance, (0.88 / len) * distance],
    minDistance: distance * 0.35,
    maxDistance: distance * 1.8,
  };
}
