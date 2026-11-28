// One-shot used by the Docker `migrate` service: migrations, then idempotent demo seed.
import { appEnvSchema, createServerEnv, databaseUrlSchema } from '@3dmini/contracts';
import { z } from 'zod';
import { createDb } from '../client.js';
import { runMigrations } from '../migrate.js';
import { seedDemo, seedPlaceholderModels } from '../seed.js';

// Validated like every other service (ADR-0031); demo data is refused in production.
const env = createServerEnv(
  {
    APP_ENV: appEnvSchema,
    DATABASE_URL: databaseUrlSchema,
    SEED_DEMO: z.enum(['true', 'false']).default('true'),
    MEDIA_DIR: z.string().min(1).default('./.data/media'),
  },
  {
    refine: (e, ctx) => {
      if (e.APP_ENV === 'production' && e.SEED_DEMO === 'true')
        ctx.addIssue({
          code: 'custom',
          path: ['SEED_DEMO'],
          message: 'must be false in production',
        });
    },
  },
);
const { db, close } = createDb(env.DATABASE_URL, {
  max: 1,
  applicationName: '3dmini-setup',
  statementTimeoutMs: 120_000,
});
try {
  await runMigrations(db);
  console.log('Migrations applied.');
  if (env.SEED_DEMO === 'false') {
    console.log('SEED_DEMO=false - demo seed skipped.');
  } else {
    await seedDemo(db, console.log);
    await seedPlaceholderModels(db, env.MEDIA_DIR, console.log);
  }
} finally {
  await close();
}
