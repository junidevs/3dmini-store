import { createDb, inboxEvents, outboxEvents, runMigrations, type DbHandle } from '@3dmini/db';
import type { INestApplicationContext } from '@nestjs/common';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';
import { OutboxRelayService } from './outbox-relay.service.js';
import { startWorker } from './run.js';

let container: StartedPostgreSqlContainer;
let handle: DbHandle;
let worker: INestApplicationContext;

const waitFor = async (check: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> => {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 200));
  }
};

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17-alpine').start();
  handle = createDb(container.getConnectionUri(), { max: 5 });
  await runMigrations(handle.db);
  worker = await startWorker(
    loadEnv({
      DATABASE_URL: container.getConnectionUri(),
      LOG_LEVEL: 'warn',
      HEARTBEAT_FILE: 'worker-alive.tmp',
    }),
    { relayLoop: false },
  );
});

afterAll(async () => {
  await worker.close();
  await handle.close();
  await container.stop();
});

describe('outbox relay + consumers', () => {
  it('publishes a pending event exactly once and the consumer records it in the inbox', async () => {
    const [event] = await handle.db
      .insert(outboxEvents)
      .values({
        type: 'catalog.product_published',
        aggregateId: 'p1',
        payload: { productId: '7c2a3a4e-9d6b-4b8e-8f00-0d5f5a1b2c3d' },
      })
      .returning();
    const relay = worker.get(OutboxRelayService);
    expect(await relay.relayOnce()).toBe(1);
    expect(await relay.relayOnce()).toBe(0);
    const [row] = await handle.db.select().from(outboxEvents).where(eq(outboxEvents.id, event!.id));
    expect(row).toMatchObject({ status: 'published' });
    await waitFor(
      async () => (await handle.db.$count(inboxEvents, eq(inboxEvents.eventId, event!.id))) === 1,
    );
  });

  it('dead-letters events with an unknown type', async () => {
    const [event] = await handle.db
      .insert(outboxEvents)
      .values({ type: 'nope.unknown', aggregateId: 'x', payload: {} })
      .returning();
    await worker.get(OutboxRelayService).relayOnce();
    const [row] = await handle.db.select().from(outboxEvents).where(eq(outboxEvents.id, event!.id));
    expect(row!.status).toBe('dead');
  });
});
