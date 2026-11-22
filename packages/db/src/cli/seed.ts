import { createDb } from '../client.js';
import { seedDemo } from '../seed.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== 'true') {
  console.log('Production: demo seed skipped (set SEED_DEMO=true to force).');
  process.exit(0);
}
const { db, close } = createDb(url, {
  max: 1,
  applicationName: '3dmini-seed',
  statementTimeoutMs: 120_000,
});
try {
  await seedDemo(db, console.log);
} finally {
  await close();
}
