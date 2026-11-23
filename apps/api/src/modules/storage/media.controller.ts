import { Controller, Get, Inject, NotFoundException, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { STORAGE_KEY_PATTERN, StorageService } from './storage.service.js';

const MIME: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  glb: 'model/gltf-binary',
  pdf: 'application/pdf',
  json: 'application/json',
  csv: 'text/csv; charset=utf-8',
};

/**
 * Public media delivery for the local StoragePort (production: Cloudflare R2 + CDN with short
 * signed URLs for 3D assets). Keys are unguessable UUID paths and immutable.
 */
@Controller('media')
export class MediaController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Get('*')
  async get(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const key = (req.params as Record<string, string | undefined>)['*'] ?? '';
    if (!STORAGE_KEY_PATTERN.test(key) || key.startsWith('private/')) throw new NotFoundException();
    const file = await this.storage.open(key);
    if (!file) throw new NotFoundException();
    const ext = key.slice(key.lastIndexOf('.') + 1);
    await reply
      .header('content-type', MIME[ext] ?? 'application/octet-stream')
      .header('content-length', String(file.size))
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'")
      .header('cross-origin-resource-policy', 'same-site')
      .send(file.stream);
  }
}
