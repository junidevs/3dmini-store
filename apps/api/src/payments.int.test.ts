import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type DbHandle,
  adminTasks,
  createDb,
  featureFlags,
  orders,
  payments,
  runMigrations,
  seedDemo,
  stockAlerts,
  variants,
} from '@3dmini/db';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

/**
 * Stripe webhook path (ADR-0026) with real signatures generated offline by the Stripe SDK:
 * signature check, exactly-once settlement, duplicate replay, disputes -> admin task. Orders
 * are placed through the simulator app; the webhook app has Stripe keys (no network calls).
 */
const WEBHOOK_SECRET = 'whsec_test_integration_secret';
let container: StartedPostgreSqlContainer;
let sim: NestFastifyApplication;
let stripeApp: NestFastifyApplication;
let handle: DbHandle;
const stripe = new Stripe('sk_test_integration');

function inject(
  app: NestFastifyApplication,
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  opts: { body?: unknown; cookie?: string; headers?: Record<string, string>; raw?: string } = {},
) {
  return app
    .getHttpAdapter()
    .getInstance()
    .inject({
      method,
      url,
      headers: {
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
        ...(opts.raw !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.headers ?? {}),
      },
      ...(opts.raw !== undefined
        ? { payload: opts.raw }
        : opts.body === undefined
          ? {}
          : { payload: opts.body as object }),
    });
}

function signed(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { raw: payload, headers: { 'stripe-signature': header } };
}

async function placeOrder(): Promise<{ orderId: string; paymentId: string; number: string }> {
  const [v] = await handle.db.select().from(variants).where(eq(variants.sku, 'ORDER-KNIGHT-32-U'));
  const add = await inject(sim, 'POST', '/v1/cart/lines', {
    body: { variantId: v?.id, quantity: 1 },
  });
  const cookie = String(add.headers['set-cookie']).split(';')[0] ?? '';
  const res = await inject(sim, 'POST', '/v1/checkout', {
    cookie,
    headers: { 'idempotency-key': `pay-int-${crypto.randomUUID()}` },
    body: {
      email: 'stripe@example.com',
      address: {
        name: 'Jan Testowy',
        line1: 'ul. Testowa 1',
        city: 'Warszawa',
        postalCode: '00-001',
        countryCode: 'PL',
      },
      shippingMethod: 'inpost_locker',
      pickupPointId: 'WAW01M',
      paymentMethod: 'card',
      consents: { terms: true, marketing: false },
      locale: 'pl',
    },
  });
  expect(res.statusCode, res.body).toBe(201);
  const body = res.json<{ orderId: string; number: string; payment: { id: string } }>();
  return { orderId: body.orderId, paymentId: body.payment.id, number: body.number };
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  handle = createDb(url, { max: 6 });
  await runMigrations(handle.db);
  await seedDemo(handle.db);
  await handle.db
    .update(featureFlags)
    .set({ enabled: true })
    .where(eq(featureFlags.key, 'checkout.enabled'));
  const media = mkdtempSync(join(tmpdir(), '3dmini-pay-'));
  sim = await createApp(loadEnv({ DATABASE_URL: url, LOG_LEVEL: 'warn', MEDIA_DIR: media }));
  stripeApp = await createApp(
    loadEnv({
      DATABASE_URL: url,
      LOG_LEVEL: 'warn',
      MEDIA_DIR: media,
      STRIPE_SECRET_KEY: 'sk_test_integration',
      STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    }),
  );
  for (const a of [sim, stripeApp]) {
    await a.init();
    await a.getHttpAdapter().getInstance().ready();
  }
});

afterAll(async () => {
  await sim.close();
  await stripeApp.close();
  await handle.close();
  await container.stop();
});

describe('Stripe webhooks', () => {
  it('rejects a missing or wrong signature', async () => {
    const event = { id: 'evt_bad', type: 'checkout.session.completed', data: { object: {} } };
    expect(
      (await inject(stripeApp, 'POST', '/v1/webhooks/stripe', { raw: JSON.stringify(event) }))
        .statusCode,
    ).toBe(403);
    const wrong = await inject(stripeApp, 'POST', '/v1/webhooks/stripe', {
      raw: JSON.stringify(event),
      headers: { 'stripe-signature': 't=1,v1=deadbeef' },
    });
    expect(wrong.statusCode).toBe(403);
  });

  it('settles a paid Checkout Session exactly once', async () => {
    const { orderId, paymentId } = await placeOrder();
    const event = {
      id: `evt_${Date.now()}`,
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_1',
          object: 'checkout.session',
          payment_status: 'paid',
          payment_intent: 'pi_test_1',
          metadata: { paymentId, orderId },
        },
      },
    };
    const first = await inject(stripeApp, 'POST', '/v1/webhooks/stripe', signed(event));
    expect(first.statusCode).toBe(200);
    expect(first.json<{ result: string }>().result).toBe('processed');
    const [p] = await handle.db.select().from(payments).where(eq(payments.id, paymentId));
    expect(p?.status).toBe('succeeded');
    expect(p?.providerRef).toBe('pi_test_1');
    const [o] = await handle.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o?.paidAt).not.toBeNull();

    const replay = await inject(stripeApp, 'POST', '/v1/webhooks/stripe', signed(event));
    expect(replay.json<{ result: string }>().result).toBe('duplicate');
  });

  it('marks an expired session as failed and records disputes as admin tasks', async () => {
    const { paymentId } = await placeOrder();
    const expired = {
      id: `evt_exp_${Date.now()}`,
      object: 'event',
      type: 'checkout.session.expired',
      data: { object: { id: 'cs_test_2', object: 'checkout.session', metadata: { paymentId } } },
    };
    expect(
      (await inject(stripeApp, 'POST', '/v1/webhooks/stripe', signed(expired))).statusCode,
    ).toBe(200);
    const [p] = await handle.db.select().from(payments).where(eq(payments.id, paymentId));
    expect(p?.status).toBe('failed');

    const dispute = {
      id: `evt_dp_${Date.now()}`,
      object: 'event',
      type: 'charge.dispute.created',
      data: {
        object: {
          id: 'dp_test_1',
          object: 'dispute',
          amount: 6599,
          currency: 'pln',
          reason: 'fraudulent',
          payment_intent: 'pi_test_1',
          evidence_details: { due_by: 1_900_000_000 },
        },
      },
    };
    expect(
      (await inject(stripeApp, 'POST', '/v1/webhooks/stripe', signed(dispute))).statusCode,
    ).toBe(200);
    const tasks = await handle.db
      .select()
      .from(adminTasks)
      .where(eq(adminTasks.dedupeKey, 'dispute:dp_test_1'));
    expect(tasks).toHaveLength(1);
  });
});

describe('stock alerts and CSV import', () => {
  it('returns a 1-based waitlist position and deduplicates sign-ups', async () => {
    const [v] = await handle.db
      .select()
      .from(variants)
      .where(eq(variants.sku, 'ORDER-KNIGHT-32-U'));
    const body = { email: 'Wait@Example.com', productId: v?.productId, kind: 'drop', locale: 'pl' };
    const a = await inject(sim, 'POST', '/v1/stock-alerts', { body });
    const b = await inject(sim, 'POST', '/v1/stock-alerts', { body });
    const c = await inject(sim, 'POST', '/v1/stock-alerts', {
      body: { ...body, email: 'second@example.com' },
    });
    expect(a.json<{ position: number }>().position).toBe(1);
    expect(b.json<{ position: number }>().position).toBe(1);
    expect(c.json<{ position: number }>().position).toBe(2);
    const rows = await handle.db.select().from(stockAlerts);
    expect(rows.filter((r) => r.email === 'wait@example.com')).toHaveLength(1);
  });

  it('validates a product CSV without writing, then imports it', async () => {
    const exported = await inject(sim, 'GET', '/v1/admin/products.csv');
    expect(exported.statusCode).toBe(200);
    const csv = exported.body.replace(/^\uFEFF/, '');
    const row = csv.split('\n')[1] ?? '';
    const cells = row.split(',');
    cells[0] = 'CSV-NEW-SKU-28';
    cells[8] = '28';
    cells[10] = '12,34'.replace(',', '.');
    const extra = `${csv.split('\n')[0]}\n${cells.join(',')}`;
    const dry = await inject(sim, 'POST', '/v1/admin/products/import?dryRun=1', {
      raw: extra,
      headers: { 'content-type': 'text/csv' },
    });
    expect(dry.statusCode).toBe(200);
    expect(
      dry.json<{ errors: unknown[]; plan: { variantsCreated: number } }>().plan.variantsCreated,
    ).toBe(1);
    const [before] = await handle.db
      .select()
      .from(variants)
      .where(eq(variants.sku, 'CSV-NEW-SKU-28'));
    expect(before).toBeUndefined();
    const write = await inject(sim, 'POST', '/v1/admin/products/import?dryRun=0', {
      raw: extra,
      headers: { 'content-type': 'text/csv' },
    });
    expect(write.json<{ errors: unknown[] }>().errors).toEqual([]);
    const [after] = await handle.db
      .select()
      .from(variants)
      .where(eq(variants.sku, 'CSV-NEW-SKU-28'));
    expect(after?.scaleMm).toBe(28);
    const bad = await inject(sim, 'POST', '/v1/admin/products/import?dryRun=1', {
      raw: `${csv.split('\n')[0]}\nBAD,x,x,x,x,x,x,x,30,x,,,,`,
      headers: { 'content-type': 'text/csv' },
    });
    expect(bad.json<{ errors: unknown[] }>().errors.length).toBeGreaterThan(0);
  });
});
