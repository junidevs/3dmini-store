import { LocalStorage } from './local.js';
import type { StoragePort } from './port.js';
import { S3Storage } from './s3.js';

export * from './keys.js';
export type { StoragePort, StoredObject } from './port.js';
export { LocalStorage } from './local.js';
export { S3Storage, type S3StorageOptions } from './s3.js';

/** Subset of the validated app env that selects and configures the adapter. */
export interface StorageEnv {
  STORAGE_DRIVER: 'local' | 's3';
  MEDIA_DIR: string;
  S3_ENDPOINT?: string | undefined;
  S3_BUCKET?: string | undefined;
  S3_REGION?: string | undefined;
  S3_ACCESS_KEY_ID?: string | undefined;
  S3_SECRET_ACCESS_KEY?: string | undefined;
}

export function createStorage(env: StorageEnv): StoragePort {
  if (env.STORAGE_DRIVER === 'local') return new LocalStorage(env.MEDIA_DIR);
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;
  // The env schema already enforces these; this guard keeps the factory safe on its own.
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY)
    throw new Error('STORAGE_DRIVER=s3 needs S3_ENDPOINT, S3_BUCKET and S3 credentials');
  return new S3Storage({
    endpoint: S3_ENDPOINT,
    bucket: S3_BUCKET,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    region: env.S3_REGION ?? 'auto',
  });
}
