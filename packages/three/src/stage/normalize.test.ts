import { describe, expect, it } from 'vitest';
import { frame, normalise } from './normalize.js';

describe('normalise', () => {
  it('stands an off-centre model in centimetres on the floor at unit height', () => {
    const n = normalise({ min: [100, 50, -20], max: [140, 250, 20] });
    expect(n.size[1]).toBeCloseTo(1);
    // min y → 0, centre x/z → 0
    expect(50 * n.scale + n.offset[1]).toBeCloseTo(0);
    expect(120 * n.scale + n.offset[0]).toBeCloseTo(0);
    expect(0 * n.scale + n.offset[2]).toBeCloseTo(0);
  });

  it('limits a wide model (wingspan) by its footprint, not its height', () => {
    const n = normalise({ min: [-5, 0, -1], max: [5, 2, 1] });
    expect(n.size[0]).toBeCloseTo(1.25);
    expect(n.size[1]).toBeLessThan(1);
  });

  it('survives a flat or degenerate box', () => {
    const n = normalise({ min: [0, 0, 0], max: [1, 0, 1] });
    expect(Number.isFinite(n.scale)).toBe(true);
  });
});

describe('frame', () => {
  it('keeps the whole bounding sphere inside a portrait and a landscape view', () => {
    for (const aspect of [0.8, 1.6]) {
      const f = frame([1, 1, 1], 30, aspect);
      const d = Math.hypot(
        f.position[0] - f.target[0],
        f.position[1] - f.target[1],
        f.position[2] - f.target[2],
      );
      const radius = 0.5 * Math.sqrt(3);
      const vHalf = (30 * Math.PI) / 360;
      const hHalf = Math.atan(Math.tan(vHalf) * aspect);
      expect(radius / d).toBeLessThanOrEqual(Math.sin(Math.min(vHalf, hHalf)) + 1e-9);
      expect(f.minDistance).toBeLessThan(d);
      expect(f.maxDistance).toBeGreaterThan(d);
    }
  });
});
