/*
 * 3D model optimisation (ADR-0031). Runs inside a worker thread (see model-optimiser.ts) so a
 * heavy source never blocks the worker's event loop; the file only imports packages (no
 * relative imports), which lets Node run it as .ts in tests and as .js from dist.
 *
 * Per variant: decode (meshopt / Draco / quantized input) -> dedup, prune, weld -> simplify to
 * the triangle budget (stepwise error bound) -> textures resized and re-encoded to WebP ->
 * meshopt compression -> watermark (asset id). The source never leaves private storage.
 */
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { type Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

export interface VariantBudget {
  triangles: number;
  textureSize: number;
  maxBytes: number;
}

export interface OptimiseOptions {
  assetId: string;
  high: VariantBudget;
  low: VariantBudget;
  /** Sources above this are refused outright (decimating them costs too much memory). */
  maxSourceTriangles: number;
}

export interface VariantResult {
  bytes: Uint8Array;
  triangles: number;
  textureSize: number;
}

export interface OptimiseResult {
  sourceTriangles: number;
  high: VariantResult;
  low: VariantResult;
}

/** Thrown for models that can never succeed (retrying is pointless). */
export class ModelRejectedError extends Error {
  override readonly name = 'ModelRejectedError';
}

let io: NodeIO | null = null;
async function getIO(): Promise<NodeIO> {
  if (io) return io;
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
    'draco3d.decoder': await draco3d.createDecoderModule(),
  });
  return io;
}

export function countTriangles(doc: Document): number {
  let total = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      // Only triangle lists count (mode 4); points/lines are ignored by the budget.
      if (prim.getMode() !== 4) continue;
      const indices = prim.getIndices();
      total +=
        (indices ? indices.getCount() : (prim.getAttribute('POSITION')?.getCount() ?? 0)) / 3;
    }
  }
  return Math.round(total);
}

function maxTextureSide(doc: Document): number {
  let side = 0;
  for (const t of doc.getRoot().listTextures()) {
    const size = t.getSize();
    if (size) side = Math.max(side, size[0], size[1]);
  }
  return side;
}

async function variant(source: Uint8Array, budget: VariantBudget, assetId: string) {
  const reader = await getIO();
  const doc = await reader.readBinary(source);
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  await doc.transform(dedup(), prune(), weld());
  // Stepwise error bound: start tight (keeps silhouettes), relax until the budget is met.
  for (const error of [0.001, 0.005, 0.02, 0.08]) {
    const tris = countTriangles(doc);
    if (tris <= budget.triangles) break;
    await doc.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio: budget.triangles / tris, error }),
    );
  }
  const triangles = countTriangles(doc);
  if (triangles > budget.triangles * 1.1)
    throw new ModelRejectedError(
      `cannot reach the ${String(budget.triangles)} triangle budget (got ${String(triangles)})`,
    );
  await doc.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      resize: [budget.textureSize, budget.textureSize],
      quality: 82,
    }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  // Watermark: the asset id travels with every exported copy (leak tracing, not DRM).
  const root = doc.getRoot();
  root.getAsset().generator = `3dmini asset-pipeline ${assetId}`;
  root.setExtras({ ...root.getExtras(), assetId });
  const bytes = await reader.writeBinary(doc);
  if (bytes.byteLength > budget.maxBytes)
    throw new ModelRejectedError(
      `optimised model is ${String(bytes.byteLength)} bytes, budget ${String(budget.maxBytes)}`,
    );
  return { bytes, triangles, textureSize: maxTextureSide(doc) };
}

export async function optimiseModel(
  source: Uint8Array,
  options: OptimiseOptions,
): Promise<OptimiseResult> {
  const reader = await getIO();
  let probe: Document;
  try {
    probe = await reader.readBinary(source);
  } catch (error) {
    throw new ModelRejectedError(`not a readable glTF 2.0 binary: ${String(error)}`);
  }
  const sourceTriangles = countTriangles(probe);
  if (sourceTriangles === 0) throw new ModelRejectedError('model has no triangle meshes');
  if (sourceTriangles > options.maxSourceTriangles)
    throw new ModelRejectedError(
      `source has ${String(sourceTriangles)} triangles, limit ${String(options.maxSourceTriangles)}`,
    );
  const high = await variant(source, options.high, options.assetId);
  const low = await variant(source, options.low, options.assetId);
  return { sourceTriangles, high, low };
}

// Thread entry: { source, options } in, { ok, result | error, rejected } out.
if (!isMainThread && parentPort && workerData) {
  const port = parentPort;
  const data = workerData as { source: Uint8Array; options: OptimiseOptions };
  optimiseModel(data.source, data.options).then(
    (result) => {
      port.postMessage({ ok: true, result }, [
        result.high.bytes.buffer as ArrayBuffer,
        result.low.bytes.buffer as ArrayBuffer,
      ]);
    },
    (error: unknown) => {
      port.postMessage({
        ok: false,
        rejected: error instanceof ModelRejectedError,
        error: error instanceof Error ? error.message : String(error),
      });
    },
  );
}
