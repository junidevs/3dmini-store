import { randomUUID } from 'node:crypto';
import type { EventEnvelope } from '@3dmini/contracts';
import { type DbHandle, mediaAssets, productMedia } from '@3dmini/db';
import { type StoragePort, createStorage } from '@3dmini/storage';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Logger } from 'pino';
import { ConsumersService } from '../consumers.service.js';
import { LOGGER, WORKER_ENV, type WorkerEnv } from '../env.js';
import { MODEL_BUDGET, ModelOptimiseError, optimiseInThread } from './model-optimiser.js';

/**
 * 3D asset pipeline consumer (ADR-0031). On `media.model_uploaded` it reads the private source,
 * optimises it in a worker thread (one model at a time: pg-boss delivers jobs of a queue
 * sequentially), writes the public high and low variants under new immutable keys and marks
 * the asset `ready`. Unusable models are marked `failed` with the reason (no retry); storage or
 * timeout errors throw, so the event is retried by the outbox / pg-boss.
 */
@Injectable()
export class AssetsService implements OnModuleInit {
  private readonly storage: StoragePort;

  constructor(
    @Inject(ConsumersService) private readonly consumers: ConsumersService,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {
    this.storage = createStorage(env);
  }

  onModuleInit(): void {
    this.consumers.subscribe('media.model_uploaded', 'assets.optimise-model', async (event, tx) => {
      await this.optimise(event, tx);
    });
  }

  private async optimise(
    event: EventEnvelope,
    tx: Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0],
  ): Promise<void> {
    const { mediaId } = event.payload as { mediaId: string };
    const [asset] = await tx
      .select({
        id: mediaAssets.id,
        kind: mediaAssets.kind,
        storageKey: mediaAssets.storageKey,
        sourceKey: mediaAssets.sourceKey,
        processing: mediaAssets.processing,
        productId: productMedia.productId,
      })
      .from(mediaAssets)
      .leftJoin(productMedia, eq(productMedia.mediaId, mediaAssets.id))
      .where(eq(mediaAssets.id, mediaId))
      .limit(1)
      .for('update', { of: mediaAssets });
    if (!asset || asset.kind !== 'glb') return; // deleted meanwhile, or not a model
    if (asset.processing) return; // already optimised (duplicate or replayed event)
    const sourceKey = asset.sourceKey ?? asset.storageKey;
    if (!sourceKey || !asset.productId) return;

    const source = await this.storage.read(sourceKey);
    if (!source) {
      await this.fail(tx, mediaId, 'source file is missing in storage');
      return;
    }
    const started = Date.now();
    let result;
    try {
      result = await optimiseInThread(
        new Uint8Array(source),
        { assetId: mediaId, ...MODEL_BUDGET },
        {
          maxOldGenerationSizeMb: this.env.ASSET_WORKER_MAX_MB,
          timeoutMs: this.env.ASSET_WORKER_TIMEOUT_MS,
        },
      );
    } catch (error) {
      if (error instanceof ModelOptimiseError && error.rejected) {
        await this.fail(tx, mediaId, error.message);
        return;
      }
      throw error; // transient: retried
    }

    // Legacy uploads kept the source at a public key: move it to private storage.
    let privateSource = sourceKey;
    if (!sourceKey.startsWith('private/')) {
      privateSource = `private/models/${asset.productId}/${mediaId}.glb`;
      await this.storage.put(privateSource, source);
    }
    const highKey = `products/${asset.productId}/${randomUUID()}.glb`;
    const lowKey = `products/${asset.productId}/${randomUUID()}.glb`;
    await this.storage.put(highKey, result.high.bytes);
    await this.storage.put(lowKey, result.low.bytes);
    await tx
      .update(mediaAssets)
      .set({
        status: 'ready',
        url: `/api/media/${highKey}`,
        storageKey: highKey,
        lowUrl: `/api/media/${lowKey}`,
        lowStorageKey: lowKey,
        sourceKey: privateSource,
        bytes: result.high.bytes.byteLength,
        processingError: null,
        processing: {
          sourceTriangles: result.sourceTriangles,
          sourceBytes: source.byteLength,
          high: {
            triangles: result.high.triangles,
            bytes: result.high.bytes.byteLength,
            textureSize: result.high.textureSize,
          },
          low: {
            triangles: result.low.triangles,
            bytes: result.low.bytes.byteLength,
            textureSize: result.low.textureSize,
          },
          finishedAt: new Date().toISOString(),
        },
      })
      .where(eq(mediaAssets.id, mediaId));
    // The old public file of a legacy upload is replaced; the source now lives privately.
    if (asset.storageKey && asset.storageKey !== privateSource && asset.storageKey === sourceKey)
      await this.storage.remove(asset.storageKey);
    this.log.info(
      {
        mediaId,
        ms: Date.now() - started,
        sourceTriangles: result.sourceTriangles,
        high: result.high.triangles,
        low: result.low.triangles,
      },
      '3d model optimised',
    );
  }

  private async fail(
    tx: Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0],
    mediaId: string,
    reason: string,
  ): Promise<void> {
    await tx
      .update(mediaAssets)
      .set({ status: 'failed', processingError: reason.slice(0, 500) })
      .where(eq(mediaAssets.id, mediaId));
    this.log.warn({ mediaId, reason }, '3d model rejected');
  }
}
