import { createDb } from '../client.js';
import { runMigrations } from '../migrate.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const { db, close } = createDb(url, {
  max: 1,
  applicationName: '3dmini-migrate',
  statementTimeoutMs: 120_000,
});
try {
  await runMigrations(db);
  console.log('Migrations applied.');
} finally {
  await close();
}
