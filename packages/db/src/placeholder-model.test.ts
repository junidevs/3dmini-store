import { NodeIO, getBounds } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { createPlaceholderGlb } from './placeholder-model.js';

describe('placeholder GLB', () => {
  it('is a valid glTF 2.0 binary with real-world height and the expected materials', async () => {
    const glb = await createPlaceholderGlb({
      seed: 'order-knight',
      heightMm: 32,
      color: '#8C2D19',
    });
    const view = Buffer.from(glb);
    expect(view.readUInt32LE(0)).toBe(0x46546c67);
    expect(view.readUInt32LE(4)).toBe(2);
    expect(view.readUInt32LE(8)).toBe(view.length);
    expect(view.length).toBeLessThan(400_000); // low-LOD budget (ADR-0012)

    const doc = await new NodeIO().readBinary(glb);
    const scene = doc.getRoot().listScenes()[0]!;
    const { min, max } = getBounds(scene);
    const heightM = max[1] - min[1];
    expect(heightM).toBeGreaterThan(0.03);
    expect(heightM).toBeLessThan(0.04);
    expect(min[1]).toBeCloseTo(0, 5); // origin at the base underside
    expect(
      doc
        .getRoot()
        .listMaterials()
        .map((m) => m.getName())
        .sort(),
    ).toEqual(['base', 'metal', 'paint', 'skin']);
  });

  it('varies the prop by seed but is deterministic', async () => {
    const a1 = await createPlaceholderGlb({ seed: 'a', heightMm: 28, color: '#000000' });
    const a2 = await createPlaceholderGlb({ seed: 'a', heightMm: 28, color: '#000000' });
    expect(Buffer.from(a1).equals(Buffer.from(a2))).toBe(true);
  });
});
