#!/usr/bin/env node
// 3D asset pipeline (MASTER_PROMPT <three_d_experience>, ADR-0012), run in GitHub Actions
// (.github/workflows/asset-pipeline.yml) or locally:
//   node scripts/asset-pipeline.mjs <source.glb> <out-dir> [--asset-id <id>]
// Steps: clean (dedup, prune, weld) -> high LOD (meshopt quantize) -> low LOD (simplify to ~20%)
// -> watermark (asset id in extras + asset generator) -> budget check. Outputs high.glb, low.glb
// and report.json. USDZ, poster and turntable frames are produced by the Blender step of the
// workflow; KTX2 needs the KTX-Software CLI (toktx) and runs there as well.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const BUDGET = { lowBytes: 400 * 1024, highBytesMobile: 3 * 1024 * 1024 };

const [source, outDir, ...rest] = process.argv.slice(2);
if (!source || !outDir) {
  console.error('usage: node scripts/asset-pipeline.mjs <source.glb> <out-dir> [--asset-id <id>]');
  process.exit(2);
}
const idFlag = rest.indexOf('--asset-id');
const assetId = idFlag >= 0 ? rest[idFlag + 1] : `asset-${Date.now().toString(36)}`;

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

async function variant(ratio) {
  const doc = await io.readBinary(new Uint8Array(await readFile(source)));
  const ops = [dedup(), prune(), weld()];
  if (ratio < 1) ops.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.001 }));
  ops.push(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await doc.transform(...ops);
  // Watermark: the asset id travels with every exported copy (leak tracing, not DRM).
  doc.getRoot().getAsset().generator = `3dmini asset-pipeline ${assetId}`;
  doc.getRoot().setExtras({ ...doc.getRoot().getExtras(), assetId });
  const triangles = doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce(
      (a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3,
      0,
    );
  return { bytes: await io.writeBinary(doc), triangles: Math.round(triangles) };
}

await mkdir(outDir, { recursive: true });
const high = await variant(1);
const low = await variant(0.2);
await writeFile(join(outDir, 'high.glb'), high.bytes);
await writeFile(join(outDir, 'low.glb'), low.bytes);
const report = {
  assetId,
  source,
  high: { bytes: high.bytes.byteLength, triangles: high.triangles },
  low: { bytes: low.bytes.byteLength, triangles: low.triangles },
  budget: BUDGET,
  withinBudget:
    low.bytes.byteLength <= BUDGET.lowBytes && high.bytes.byteLength <= BUDGET.highBytesMobile,
};
await writeFile(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.withinBudget) {
  console.error('asset exceeds the 3D budget (ADR-0012) - decimate the source or split the model');
  process.exit(1);
}
