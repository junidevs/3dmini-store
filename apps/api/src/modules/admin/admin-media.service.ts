import { randomUUID } from 'node:crypto';
import { accentColorFromPixels } from '@3dmini/contracts';
import { type DbHandle, mediaAssets, productMedia, products } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import sharp, { type Metadata } from 'sharp';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import { StorageService } from '../storage/storage.service.js';

export type UploadKind = 'image' | 'poster' | 'glb';

const GLB_MAGIC = 0x46546c67; // "glTF"
const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);
const MAX_IMAGE_SIDE = 2400;

/** Checks the binary glTF 2.0 header: magic, version 2 and a length that matches the file. */
export function isValidGlb(data: Buffer): boolean {
  if (data.length < 20) return false;
  return (
    data.readUInt32LE(0) === GLB_MAGIC &&
    data.readUInt32LE(4) === 2 &&
    data.readUInt32LE(8) === data.length
  );
}

/**
 * Product media uploads (S1/S2, MASTER_PROMPT <security> uploads): images are decoded and
 * re-encoded to WebP (EXIF stripped, size capped, pixel bomb limit); GLB models are accepted
 * only with a valid glTF 2.0 header. Files go to the StoragePort under generated keys.
 */
@Injectable()
export class AdminMediaService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async prepare(kind: UploadKind, data: Buffer, productId: string) {
    const id = randomUUID();
    if (kind === 'glb') {
      if (!isValidGlb(data))
        throw ProblemException.unprocessable('File is not a valid binary glTF 2.0 (.glb) model');
      return {
        key: `products/${productId}/${id}.glb`,
        body: data,
        mime: 'model/gltf-binary',
        width: 0,
        height: 0,
        dominantColor: null,
      };
    }
    let meta: Metadata;
    try {
      meta = await sharp(data, { limitInputPixels: 60_000_000 }).metadata();
    } catch {
      throw ProblemException.unprocessable('File is not a supported image');
    }
    if (!IMAGE_FORMATS.has(meta.format)) {
      throw ProblemException.unprocessable('Only JPEG, PNG, WebP or AVIF images are accepted');
    }
    const { data: out, info } = await sharp(data, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize({
        width: MAX_IMAGE_SIDE,
        height: MAX_IMAGE_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    // Atmosphere tint (ADR-0029): accent colour from a 24x24 thumbnail, computed once here.
    const thumb = await sharp(out).resize(24, 24, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    return {
      key: `products/${productId}/${id}.webp`,
      body: out,
      mime: 'image/webp',
      width: info.width,
      height: info.height,
      dominantColor: accentColorFromPixels(new Uint8Array(thumb), 24),
    };
  }

  async upload(
    productId: string,
    kind: UploadKind,
    data: Buffer,
    actor: string,
  ): Promise<{ id: string; url: string }> {
    const [product] = await this.handle.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (!product) throw ProblemException.notFound('Product not found');
    const file = await this.prepare(kind, data, productId);
    await this.storage.put(file.key, file.body);
    try {
      return await this.handle.db.transaction(async (tx) => {
        if (kind === 'poster') {
          await tx.execute(sql`
            UPDATE media_assets SET kind = 'image'
            WHERE kind = 'poster' AND id IN (SELECT media_id FROM product_media WHERE product_id = ${productId})`);
        }
        const url = `/api/media/${file.key}`;
        const [asset] = await tx
          .insert(mediaAssets)
          .values({
            kind,
            url,
            width: file.width,
            height: file.height,
            storageKey: file.key,
            mime: file.mime,
            bytes: file.body.length,
            dominantColor: file.dominantColor,
            isPlaceholder: false,
          })
          .returning({ id: mediaAssets.id });
        if (!asset) throw new Error('insert failed');
        const [pos] = await tx
          .select({ next: sql<number>`coalesce(max(${productMedia.position}) + 1, 0)::int` })
          .from(productMedia)
          .where(eq(productMedia.productId, productId));
        await tx.insert(productMedia).values({
          productId,
          mediaId: asset.id,
          position: kind === 'poster' ? -1 : (pos?.next ?? 0),
        });
        await this.audit.record(tx, {
          actor,
          action: 'media.uploaded',
          entity: 'product',
          entityId: productId,
          diff: { mediaId: asset.id, kind, bytes: file.body.length },
        });
        return { id: asset.id, url };
      });
    } catch (error) {
      await this.storage.remove(file.key);
      throw error;
    }
  }

  async update(
    productId: string,
    mediaId: string,
    input: { altPl: string; altEn: string; position: number; kind: UploadKind },
    actor: string,
  ): Promise<void> {
    await this.handle.db.transaction(async (tx) => {
      const [link] = await tx
        .select({ kind: mediaAssets.kind })
        .from(productMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
        .where(and(eq(productMedia.productId, productId), eq(productMedia.mediaId, mediaId)))
        .limit(1);
      if (!link) throw ProblemException.notFound('Media not found');
      if ((link.kind === 'glb') !== (input.kind === 'glb')) {
        throw ProblemException.unprocessable(
          'A 3D model cannot become an image or the other way round',
        );
      }
      if (input.kind === 'poster') {
        await tx.execute(sql`
          UPDATE media_assets SET kind = 'image'
          WHERE kind = 'poster' AND id <> ${mediaId}
            AND id IN (SELECT media_id FROM product_media WHERE product_id = ${productId})`);
      }
      await tx
        .update(mediaAssets)
        .set({ altPl: input.altPl, altEn: input.altEn, kind: input.kind })
        .where(eq(mediaAssets.id, mediaId));
      await tx
        .update(productMedia)
        .set({ position: input.position })
        .where(and(eq(productMedia.productId, productId), eq(productMedia.mediaId, mediaId)));
      await this.audit.record(tx, {
        actor,
        action: 'media.updated',
        entity: 'product',
        entityId: productId,
        diff: { mediaId, ...input },
      });
    });
  }

  async remove(productId: string, mediaId: string, actor: string): Promise<void> {
    const key = await this.handle.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(productMedia)
        .where(and(eq(productMedia.productId, productId), eq(productMedia.mediaId, mediaId)))
        .returning();
      if (deleted.length === 0) throw ProblemException.notFound('Media not found');
      const stillUsed = await tx.$count(productMedia, eq(productMedia.mediaId, mediaId));
      let storageKey: string | null = null;
      if (stillUsed === 0) {
        const [asset] = await tx
          .delete(mediaAssets)
          .where(eq(mediaAssets.id, mediaId))
          .returning({ key: mediaAssets.storageKey });
        storageKey = asset?.key ?? null;
      }
      await this.audit.record(tx, {
        actor,
        action: 'media.removed',
        entity: 'product',
        entityId: productId,
        diff: { mediaId },
      });
      return storageKey;
    });
    if (key) await this.storage.remove(key);
  }
}
