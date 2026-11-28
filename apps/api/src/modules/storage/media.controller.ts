import { Controller, Get, Inject, NotFoundException, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { contentTypeFor } from '@3dmini/storage';
import { StorageService, isPublicKey } from './storage.service.js';

/**
 * Public media delivery for every StoragePort adapter (local volume or private R2 bucket,
 * ADR-0031). Keys are unguessable UUID paths and immutable, so Cloudflare caches the responses
 * for a year; `private/` keys (model sources, exports) are never served.
 */
@Controller('media')
export class MediaController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Get('*')
  async get(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const key = (req.params as Record<string, string | undefined>)['*'] ?? '';
    if (!isPublicKey(key)) throw new NotFoundException();
    const file = await this.storage.open(key);
    if (!file) throw new NotFoundException();
    await reply
      .header('content-type', contentTypeFor(key))
      .header('content-length', String(file.size))
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'")
      .header('cross-origin-resource-policy', 'same-site')
      .send(file.stream);
  }
}
