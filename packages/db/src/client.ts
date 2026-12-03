import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Database;
  pool: pg.Pool;
  close: () => Promise<void>;
}

export interface CreateDbOptions {
  max?: number;
  applicationName?: string;
  statementTimeoutMs?: number;
}

/** One pool per process. Statement timeout caps runaway queries (threat model T17). */
export function createDb(connectionString: string, options: CreateDbOptions = {}): DbHandle {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    application_name: options.applicationName ?? '3dmini',
    statement_timeout: options.statementTimeoutMs ?? 10_000,
    idleTimeoutMillis: 30_000,
  });
  const open = new Set<pg.PoolClient>();
  pool.on('connect', (client) => {
    open.add(client);
    client.once('end', () => open.delete(client));
  });
  const db = drizzle({ client: pool, schema, casing: 'snake_case' });
  // pool.end() resolves before the sockets close; wait for them so a database shut down right
  // after close() cannot reach a still-connected idle client.
  const close = async () => {
    const closed = [...open].map(
      (c) =>
        new Promise<void>((r) => {
          c.once('end', () => {
            r();
          });
        }),
    );
    await pool.end();
    await Promise.all(closed);
  };
  return { db, pool, close };
}
