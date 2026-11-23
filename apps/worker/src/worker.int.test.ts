import {
  createDb,
  inboxEvents,
  inventoryLevels,
  orderLines,
  orders,
  outboxEvents,
  payments,
  runMigrations,
  seedDemo,
  stockReservations,
  variants,
  type DbHandle,
} from '@3dmini/db';
import { SchedulesService } from './schedules.service.js';
import type { INestApplicationContext } from '@nestjs/common';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { and, eq } from 'drizzle-orm';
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
    // Every subscriber (event-log, seo.indexnow) processes it exactly once.
    await waitFor(
      async () =>
        (await handle.db.$count(
          inboxEvents,
          and(eq(inboxEvents.eventId, event!.id), eq(inboxEvents.consumer, 'event-log')),
        )) === 1 &&
        (await handle.db.$count(
          inboxEvents,
          and(eq(inboxEvents.eventId, event!.id), eq(inboxEvents.consumer, 'seo.indexnow')),
        )) === 1,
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

describe('reservation sweeper (ADR-0010 safety net)', () => {
  it('releases expired reservations and cancels the unpaid order', async () => {
    await seedDemo(handle.db);
    const [v] = await handle.db.select().from(variants).limit(1);
    await handle.db
      .update(inventoryLevels)
      .set({ onHand: 5, reserved: 2 })
      .where(eq(inventoryLevels.variantId, v!.id));
    const [o] = await handle.db
      .insert(orders)
      .values({
        number: '3DM-TEST-1',
        email: 'a@b.pl',
        countryCode: 'PL',
        currency: 'PLN',
        taxRegime: 'vat_active',
        subtotalMinor: 100,
        totalMinor: 100,
        shippingMethod: 'inpost_locker',
        shippingAddress: {},
        paymentMethod: 'card',
        lookupTokenHash: 'x',
        consents: {},
      })
      .returning();
    await handle.db.insert(orderLines).values({
      orderId: o!.id,
      variantId: v!.id,
      productId: v!.productId,
      sku: v!.sku,
      name: 'x',
      scaleMm: 32,
      finish: 'unpainted',
      availability: 'in_stock',
      quantity: 2,
      unitPriceMinor: 50,
      totalMinor: 100,
      vatRateBp: 2300,
      vatMinor: 19,
      status: 'pending_payment',
    });
    await handle.db.insert(payments).values({
      orderId: o!.id,
      provider: 'simulator',
      method: 'card',
      amountMinor: 100,
      currency: 'PLN',
    });
    await handle.db.insert(stockReservations).values({
      orderId: o!.id,
      variantId: v!.id,
      quantity: 2,
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(await worker.get(SchedulesService).sweepReservations()).toBe(1);
    const [lvl] = await handle.db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, v!.id));
    const [after] = await handle.db.select().from(orders).where(eq(orders.id, o!.id));
    expect(lvl).toMatchObject({ onHand: 5, reserved: 0 });
    expect(after!.status).toBe('cancelled');
    expect(await worker.get(SchedulesService).sweepReservations()).toBe(0);
  });
});
