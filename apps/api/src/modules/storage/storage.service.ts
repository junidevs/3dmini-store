import type { Readable } from 'node:stream';
import { type StoragePort, createStorage } from '@3dmini/storage';
import { Inject, Injectable } from '@nestjs/common';
import { API_ENV, type ApiEnv } from '../../config/env.js';

export { STORAGE_KEY_PATTERN, isPublicKey } from '@3dmini/storage';

/**
 * StoragePort for the API (ADR-0031): local filesystem in development, Cloudflare R2 (S3 API)
 * in production, selected by STORAGE_DRIVER. Thin Nest wrapper around `@3dmini/storage`.
 */
@Injectable()
export class StorageService {
  private readonly port: StoragePort;

  constructor(@Inject(API_ENV) env: ApiEnv) {
    this.port = createStorage(env);
  }

  get driver(): StoragePort['driver'] {
    return this.port.driver;
  }

  put(key: string, data: Uint8Array, contentType?: string): Promise<void> {
    return this.port.put(key, data, contentType);
  }

  open(key: string): Promise<{ stream: Readable; size: number } | null> {
    return this.port.open(key);
  }

  read(key: string): Promise<Buffer | null> {
    return this.port.read(key);
  }

  remove(key: string): Promise<void> {
    return this.port.remove(key);
  }

  ping(): Promise<boolean> {
    return this.port.ping();
  }
}
