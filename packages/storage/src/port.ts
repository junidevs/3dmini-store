import type { Readable } from 'node:stream';

export interface StoredObject {
  stream: Readable;
  size: number;
}

/**
 * StoragePort (ADR-0012, ADR-0031). Keys are validated by every adapter; objects are immutable
 * (a new upload gets a new key), so callers never overwrite a key that is being served.
 */
export interface StoragePort {
  readonly driver: 'local' | 's3';
  put(key: string, data: Uint8Array, contentType?: string): Promise<void>;
  /** Streaming read for delivery; null when the object does not exist. */
  open(key: string): Promise<StoredObject | null>;
  /** Whole object in memory (processing jobs); null when missing. */
  read(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
  /** Readiness probe: the backend answers (bucket reachable / directory writable). */
  ping(): Promise<boolean>;
}
