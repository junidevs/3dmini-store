import { NodeIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { denseModel } from './dense-model.test-util.js';
import { ModelOptimiseError, optimiseInThread } from './model-optimiser.js';
import { countTriangles, optimiseModel } from './optimise.thread.js';

const budget = {
  high: { triangles: 20_000, textureSize: 2048, maxBytes: 8 * 1024 * 1024 },
  low: { triangles: 4_000, textureSize: 1024, maxBytes: 2 * 1024 * 1024 },
  maxSourceTriangles: 1_000_000,
};

describe('model optimiser (ADR-0031)', () => {
  it('decimates a dense model into high and low variants within budget', async () => {
    const source = await denseModel(160); // 51 200 triangles
    const result = await optimiseModel(source, { assetId: 'test-asset', ...budget });
    expect(result.sourceTriangles).toBe(51_200);
    expect(result.high.triangles).toBeLessThanOrEqual(budget.high.triangles * 1.1);
    expect(result.low.triangles).toBeLessThanOrEqual(budget.low.triangles * 1.1);
    expect(result.low.triangles).toBeGreaterThan(0);
    expect(result.low.bytes.byteLength).toBeLessThan(result.high.bytes.byteLength);
    // Output is meshopt-compressed and watermarked; the viewer decodes it.
    const text = new TextDecoder().decode(result.high.bytes.subarray(20, 4000));
    expect(text).toContain('EXT_meshopt_compression');
    expect(text).toContain('test-asset');
  }, 60_000);

  it('keeps small models untouched in geometry', async () => {
    const source = await denseModel(20); // 800 triangles
    const result = await optimiseModel(source, { assetId: 'small', ...budget });
    expect(result.high.triangles).toBe(800);
    expect(result.low.triangles).toBe(800);
  });

  it('refuses sources above the hard limit and broken files', async () => {
    const source = await denseModel(40); // 3 200 triangles
    await expect(
      optimiseModel(source, { assetId: 'x', ...budget, maxSourceTriangles: 1000 }),
    ).rejects.toThrow(/limit 1000/);
    await expect(
      optimiseModel(new TextEncoder().encode('not a model'), { assetId: 'x', ...budget }),
    ).rejects.toThrow(/not a readable glTF/);
  });

  it('runs in a worker thread and reports rejections as permanent', async () => {
    const source = await denseModel(60);
    const result = await optimiseInThread(
      source,
      { assetId: 'thread', ...budget },
      { maxOldGenerationSizeMb: 512, timeoutMs: 60_000 },
    );
    expect(result.low.triangles).toBeLessThanOrEqual(budget.low.triangles * 1.1);
    const failure = await optimiseInThread(
      new TextEncoder().encode('garbage'),
      { assetId: 'thread', ...budget },
      { maxOldGenerationSizeMb: 512, timeoutMs: 60_000 },
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ModelOptimiseError);
    expect((failure as ModelOptimiseError).rejected).toBe(true);
  }, 60_000);

  it('counts only triangle primitives', async () => {
    const doc = await new NodeIO().readBinary(await denseModel(10));
    expect(countTriangles(doc)).toBe(200);
  });
});
