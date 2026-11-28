import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { AwsClient } from 'aws4fetch';
import { assertKey, contentTypeFor, isValidKey } from './keys.js';
import type { StoragePort, StoredObject } from './port.js';

export interface S3StorageOptions {
  /** https://<account>.r2.cloudflarestorage.com (R2) or any S3-compatible endpoint. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** R2 uses "auto". */
  region?: string;
  /** Per-request timeout; uploads of 3D sources get the long one. */
  timeoutMs?: number;
  uploadTimeoutMs?: number;
}

/**
 * S3-compatible adapter (Cloudflare R2 in production, ADR-0031). Path-style requests signed
 * with SigV4 (aws4fetch, no AWS SDK), bounded retries and timeouts so a slow bucket can never
 * hold API requests or worker jobs forever. The bucket stays private: the API streams public
 * objects and Cloudflare caches them (immutable keys).
 */
export class S3Storage implements StoragePort {
  readonly driver = 's3' as const;
  private readonly client: AwsClient;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly uploadTimeoutMs: number;

  constructor(options: S3StorageOptions) {
    this.client = new AwsClient({
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      region: options.region ?? 'auto',
      service: 's3',
      retries: 2,
    });
    this.base = `${options.endpoint.replace(/\/+$/, '')}/${options.bucket}`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.uploadTimeoutMs = options.uploadTimeoutMs ?? 120_000;
  }

  private url(key: string): string {
    assertKey(key);
    return `${this.base}/${key}`;
  }

  private async request(
    key: string,
    init: RequestInit & { timeoutMs?: number },
  ): Promise<Response> {
    const { timeoutMs, ...rest } = init;
    return this.client.fetch(this.url(key), {
      ...rest,
      signal: AbortSignal.timeout(timeoutMs ?? this.timeoutMs),
    });
  }

  async put(key: string, data: Uint8Array, contentType?: string): Promise<void> {
    const res = await this.request(key, {
      method: 'PUT',
      body: data,
      headers: {
        'content-type': contentType ?? contentTypeFor(key),
        'content-length': String(data.byteLength),
      },
      timeoutMs: this.uploadTimeoutMs,
    });
    if (!res.ok) throw new Error(`storage put failed: ${String(res.status)}`);
    await res.body?.cancel();
  }

  async open(key: string): Promise<StoredObject | null> {
    if (!isValidKey(key)) return null;
    const res = await this.request(key, { method: 'GET' });
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      throw new Error(`storage get failed: ${String(res.status)}`);
    }
    const size = Number(res.headers.get('content-length') ?? '0');
    return { stream: Readable.fromWeb(res.body as WebReadableStream<Uint8Array>), size };
  }

  async read(key: string): Promise<Buffer | null> {
    if (!isValidKey(key)) return null;
    const res = await this.request(key, { method: 'GET', timeoutMs: this.uploadTimeoutMs });
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`storage get failed: ${String(res.status)}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    const res = await this.request(key, { method: 'DELETE' });
    await res.body?.cancel();
    if (!res.ok && res.status !== 404)
      throw new Error(`storage delete failed: ${String(res.status)}`);
  }

  async ping(): Promise<boolean> {
    try {
      // HEAD of a key that need not exist: 200/404 = reachable and authorised; 403 = bad token.
      const res = await this.request('private/healthcheck.json', {
        method: 'HEAD',
        timeoutMs: 5000,
      });
      await res.body?.cancel();
      return res.ok || res.status === 404;
    } catch {
      return false;
    }
  }
}
