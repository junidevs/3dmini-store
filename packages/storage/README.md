# @3dmini/storage

A small StoragePort for Node.js services: one interface, two adapters.

- `LocalStorage(dir)`: filesystem, for development and single-node setups.
- `S3Storage({ endpoint, bucket, accessKeyId, secretAccessKey })`: any S3-compatible store
  (Cloudflare R2 in production). SigV4 via [aws4fetch](https://github.com/mhart/aws4fetch), no
  AWS SDK; bounded retries and per-request timeouts.

Keys are validated by both adapters (`[a-z0-9-]` segments and a known extension), which also
blocks path traversal. Keys under `private/` are never public (`isPublicKey`).

```ts
import { createStorage } from '@3dmini/storage';

const storage = createStorage(env); // STORAGE_DRIVER=local|s3 + MEDIA_DIR / S3_* variables
await storage.put('products/p1/m1.glb', bytes);
const file = await storage.open('products/p1/m1.glb'); // { stream, size } | null
```

Tests: unit (`pnpm test`) and integration against Adobe S3Mock (`pnpm test:integration`, needs
Docker).

Not published yet (`"private": true`). Licence: MIT, see [LICENSE](./LICENSE).
