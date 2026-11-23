// One-shot used by the Docker `migrate` service: migrations, then idempotent demo seed.
import { createDb } from '../client.js';
import { runMigrations } from '../migrate.js';
import { seedDemo, seedPlaceholderModels } from '../seed.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const { db, close } = createDb(url, {
  max: 1,
  applicationName: '3dmini-setup',
  statementTimeoutMs: 120_000,
});
try {
  await runMigrations(db);
  console.log('Migrations applied.');
  if (process.env.SEED_DEMO === 'false') {
    console.log('SEED_DEMO=false - demo seed skipped.');
  } else {
    await seedDemo(db, console.log);
    await seedPlaceholderModels(db, process.env.MEDIA_DIR ?? './.data/media', console.log);
  }
} finally {
  await close();
}
