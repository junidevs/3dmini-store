import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type DbHandle,
  createDb,
  featureFlags,
  inventoryLevels,
  orderLines,
  orders,
  outboxEvents,
  productTranslations,
  runMigrations,
  seedDemo,
  variants,
} from '@3dmini/db';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

let container: StartedPostgreSqlContainer;
let app: NestFastifyApplication;
let handle: DbHandle;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
async function call(
  method: Method,
  url: string,
  opts: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
) {
  const res = await app
    .getHttpAdapter()
    .getInstance()
    .inject({
      method,
      url,
      headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.headers ?? {}) },
      ...(opts.body === undefined ? {} : { payload: opts.body as object }),
    });
  return res;
}
const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? (raw[0] as string) : (raw as string | undefined);
  return first?.split(';')[0] ?? '';
};
let keySeq = 0;
const idem = () => ({ 'idempotency-key': `test-key-${Date.now()}-${++keySeq}-abcdefgh` });

const address = {
  name: 'Jan Testowy',
  line1: 'ul. Testowa 1',
  city: 'Warszawa',
  postalCode: '00-001',
  countryCode: 'PL',
};
const checkoutBody = (payment: string) => ({
  email: 'jan@example.com',
  address,
  shippingMethod: payment === 'cod' ? 'inpost_courier' : 'inpost_locker',
  ...(payment === 'cod' ? {} : { pickupPointId: 'WAW01M' }),
  paymentMethod: payment,
  consents: { terms: true, marketing: false },
  locale: 'pl',
});

async function variantBySku(sku: string) {
  const [v] = await handle.db.select().from(variants).where(eq(variants.sku, sku)).limit(1);
  return v!;
}
async function stock(variantId: string) {
  const [l] = await handle.db
    .select()
    .from(inventoryLevels)
    .where(eq(inventoryLevels.variantId, variantId))
    .limit(1);
  return l!;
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
  await handle.db
    .update(featureFlags)
    .set({ enabled: true })
    .where(eq(featureFlags.key, 'payments.cod.enabled'));
  app = await createApp(
    loadEnv({
      DATABASE_URL: url,
      LOG_LEVEL: 'warn',
      MEDIA_DIR: mkdtempSync(join(tmpdir(), '3dmini-shop-')),
    }),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app.close();
  await handle.close();
  await container.stop();
});

describe('commerce flow (S4-S9)', () => {
  let sid = '';
  let orderNumber = '';
  let orderId = '';
  let lookupToken = '';

  it('cart -> checkout (idempotent) -> payment -> stock committed', async () => {
    const v = await variantBySku('ORDER-KNIGHT-32-U');
    const before = await stock(v.id);
    const add = await call('POST', '/v1/cart/lines', { body: { variantId: v.id, quantity: 2 } });
    expect(add.statusCode).toBe(200);
    const cart = cookieOf(add);
    expect(cart).toMatch(/^cart=/);
    const view = add.json<{ pricing: { subtotalMinor: number; totalMinor: number } }>();
    expect(view.pricing.subtotalMinor).toBe(11800);

    const forged = await call('POST', '/v1/cart/lines', {
      cookie: cart,
      body: { variantId: v.id, quantity: 1, priceMinor: 1 },
    });
    expect(forged.statusCode).toBe(400); // zero-trust pricing: unknown fields rejected

    const options = (await call('GET', '/v1/checkout/options', { cookie: cart })).json<{
      shipping: { id: string; eta: { from: string } }[];
      payment: { cod: boolean; blik: boolean };
    }>();
    expect(options.shipping.map((s) => s.id)).toContain('inpost_locker');
    expect(options.payment.blik).toBe(true);

    expect(
      (await call('POST', '/v1/checkout', { cookie: cart, body: checkoutBody('blik') })).statusCode,
    ).toBe(400); // no Idempotency-Key
    const headers = idem();
    const res = await call('POST', '/v1/checkout', {
      cookie: cart,
      body: checkoutBody('blik'),
      headers,
    });
    expect(res.statusCode).toBe(201);
    const placed = res.json<{
      orderId: string;
      number: string;
      lookupToken: string;
      payment: { id: string; url: string };
    }>();
    const replay = await call('POST', '/v1/checkout', {
      cookie: cart,
      body: checkoutBody('blik'),
      headers,
    });
    expect(replay.json<{ number: string }>().number).toBe(placed.number);
    expect(
      (
        await call('POST', '/v1/checkout', {
          cookie: cart,
          body: { ...checkoutBody('blik'), email: 'other@example.com' },
          headers,
        })
      ).statusCode,
    ).toBe(422);

    orderNumber = placed.number;
    orderId = placed.orderId;
    lookupToken = placed.lookupToken;
    expect((await stock(v.id)).reserved).toBe(before.reserved + 2);

    const sig = new URL(`http://x${placed.payment.url}`).searchParams.get('s')!;
    expect(
      (
        await call('POST', `/v1/payments/simulator/${placed.payment.id}/complete`, {
          body: { s: 'forged', outcome: 'success' },
        })
      ).statusCode,
    ).toBe(404);
    const paid = await call('POST', `/v1/payments/simulator/${placed.payment.id}/complete`, {
      body: { s: sig, outcome: 'success' },
    });
    expect(paid.json()).toMatchObject({ status: 'succeeded' });
    await call('POST', `/v1/payments/simulator/${placed.payment.id}/complete`, {
      body: { s: sig, outcome: 'success' },
    }); // idempotent
    const after = await stock(v.id);
    expect(after).toMatchObject({ onHand: before.onHand - 2, reserved: before.reserved });

    const order = await call('GET', `/v1/orders/${orderNumber}?t=${lookupToken}`);
    expect(order.json()).toMatchObject({ status: 'paid', can: { cancel: true, invoice: true } });
    expect(
      (await call('GET', `/v1/orders/${orderNumber}?email=wrong@example.com`)).statusCode,
    ).toBe(404);
    const events = await handle.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, orderId));
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['orders.order_placed', 'payments.payment_succeeded']),
    );
  });

  it('two checkouts racing for the last unit: exactly one wins', async () => {
    const v = await variantBySku('ABYSS-CAPTAIN-54-P');
    await handle.db
      .update(inventoryLevels)
      .set({ onHand: 1, reserved: 0 })
      .where(eq(inventoryLevels.variantId, v.id));
    const carts: string[] = [];
    for (let i = 0; i < 2; i++) {
      const add = await call('POST', '/v1/cart/lines', { body: { variantId: v.id, quantity: 1 } });
      carts.push(cookieOf(add));
    }
    const results = await Promise.all(
      carts.map((c) =>
        call('POST', '/v1/checkout', { cookie: c, body: checkoutBody('card'), headers: idem() }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await stock(v.id)).toMatchObject({ onHand: 1, reserved: 1 });
  });

  it('production -> packing (edition) -> shipment -> delivery -> withdrawal -> refund', async () => {
    const detail = (await call('GET', `/v1/admin/orders/${orderId}`)).json<{
      lines: { id: string }[];
    }>();
    const lineId = detail.lines[0]!.id;
    expect(
      (
        await call('POST', `/v1/admin/order-lines/${lineId}/transition`, {
          body: { to: 'shipped' },
        })
      ).statusCode,
    ).toBe(422);
    for (const to of ['in_production', 'quality_check', 'packing', 'ready_to_ship']) {
      expect(
        (await call('POST', `/v1/admin/order-lines/${lineId}/transition`, { body: { to } }))
          .statusCode,
      ).toBe(204);
    }
    expect(
      (await call('POST', `/v1/orders/${orderNumber}/cancel?t=${lookupToken}`)).statusCode,
    ).toBe(409);
    const shipment = await call('POST', `/v1/admin/orders/${orderId}/shipments`, {
      body: { weightGrams: 180, packaging: 'paper:120, plastic:8' },
    });
    expect(shipment.statusCode).toBe(201);
    const shipmentId = shipment.json<{ id: string }>().id;
    expect((await call('POST', `/v1/admin/shipments/${shipmentId}/ship`)).statusCode).toBe(204);
    expect((await call('POST', `/v1/admin/shipments/${shipmentId}/deliver`)).statusCode).toBe(204);

    const view = (await call('GET', `/v1/orders/${orderNumber}?t=${lookupToken}`)).json<{
      status: string;
      lines: { id: string; canWithdraw: boolean }[];
    }>();
    expect(view.status).toBe('delivered');
    expect(view.lines[0]!.canWithdraw).toBe(true);
    const w = await call('POST', `/v1/orders/${orderNumber}/withdrawals?t=${lookupToken}`, {
      body: { lineIds: [lineId], name: 'Jan Testowy', email: 'jan@example.com' },
      headers: idem(),
    });
    expect(w.statusCode).toBe(201);
    const wid = (await call('GET', '/v1/admin/withdrawals')).json<{ id: string }[]>()[0]!.id;
    expect((await call('POST', `/v1/admin/withdrawals/${wid}/received`)).statusCode).toBe(204);
    expect(
      (
        await call('POST', `/v1/admin/orders/${orderId}/refunds`, {
          body: { amountMinor: 999_999, reason: 'too much' },
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await call('POST', `/v1/admin/orders/${orderId}/refunds`, {
          body: { amountMinor: 11800, reason: 'withdrawal' },
        })
      ).statusCode,
    ).toBe(201);

    const fin = (
      await call('GET', `/v1/admin/finance/${new Date().toISOString().slice(0, 7)}`)
    ).json<{
      orders: unknown[];
      refunds: unknown[];
      packagingByCountry: Record<string, Record<string, number>>;
    }>();
    expect(fin.orders.length).toBeGreaterThan(0);
    expect(fin.refunds.length).toBe(1);
    expect(fin.packagingByCountry.PL).toMatchObject({ paper: 120, plastic: 8 });
  });

  it('COD order: stock committed at once, customer can cancel and stock returns', async () => {
    const v = await variantBySku('LONGBOW-ARCHER-28-U');
    const before = await stock(v.id);
    const add = await call('POST', '/v1/cart/lines', { body: { variantId: v.id, quantity: 1 } });
    const res = await call('POST', '/v1/checkout', {
      cookie: cookieOf(add),
      body: checkoutBody('cod'),
      headers: idem(),
    });
    expect(res.statusCode).toBe(201);
    const placed = res.json<{ number: string; lookupToken: string; payment: null }>();
    expect(placed.payment).toBeNull();
    expect((await stock(v.id)).onHand).toBe(before.onHand - 1);
    expect(
      (await call('POST', `/v1/orders/${placed.number}/cancel?t=${placed.lookupToken}`)).statusCode,
    ).toBe(204);
    expect((await stock(v.id)).onHand).toBe(before.onHand);
  });

  it('claim needs the one-time code; tickets and magic-link sign-in work', async () => {
    const detail = (await call('GET', `/v1/orders/${orderNumber}?t=${lookupToken}`)).json<{
      lines: { id: string }[];
    }>();
    const lineId = detail.lines[0]!.id;
    // Line is returned now - claims are only for shipped/delivered lines.
    expect(
      (
        await call('POST', `/v1/orders/${orderNumber}/claims?t=${lookupToken}`, {
          body: {
            lineId,
            kind: 'print_defect',
            description: 'Broken sword tip on arrival',
            verificationCode: 'AAAAAA',
          },
          headers: idem(),
        })
      ).statusCode,
    ).toBe(422);

    const ticket = await call('POST', '/v1/support/tickets', {
      body: {
        email: 'jan@example.com',
        topic: 'order',
        subject: 'Pytanie',
        message: 'Kiedy wyślecie paczkę?',
        orderNumber,
      },
    });
    expect(ticket.statusCode).toBe(201);

    expect(
      (
        await call('POST', '/v1/auth/magic-link', {
          body: { email: 'Jan@Example.com', locale: 'pl' },
        })
      ).statusCode,
    ).toBe(204);
    const [evt] = await handle.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.type, 'identity.magic_link_requested'))
      .orderBy(desc(outboxEvents.occurredAt))
      .limit(1);
    const token = (evt!.payload as { token: string }).token;
    const verified = await call('POST', '/v1/auth/magic-link/verify', { body: { token } });
    expect(verified.statusCode).toBe(200);
    sid = cookieOf(verified);
    expect((await call('POST', '/v1/auth/magic-link/verify', { body: { token } })).statusCode).toBe(
      422,
    ); // single use
    const account = (await call('GET', '/v1/account', { cookie: sid })).json<{
      customer: { email: string };
      orders: { number: string }[];
    }>();
    expect(account.customer.email).toBe('jan@example.com');
    expect(account.orders.map((o) => o.number)).toContain(orderNumber);
    expect((await call('GET', `/v1/orders/${orderNumber}`, { cookie: sid })).statusCode).toBe(200);
  });

  it('verified-purchase review: shipped line, moderation, rating on the product (ADR-0030)', async () => {
    const v = await variantBySku('LONGBOW-ARCHER-28-U');
    const productId = v.productId;
    const review = {
      productId,
      rating: 5,
      title: 'Świetny detal',
      body: 'Ostre detale, łatwe składanie, polecam.',
      displayName: 'Jan T.',
      locale: 'pl',
    };
    expect((await call('POST', '/v1/account/reviews', { body: review })).statusCode).toBe(401);
    const early = await call('POST', '/v1/account/reviews', { cookie: sid, body: review });
    expect(early.json()).toMatchObject({ status: 403, code: 'review_not_allowed' });

    const add = await call('POST', '/v1/cart/lines', { body: { variantId: v.id, quantity: 1 } });
    const placed = (
      await call('POST', '/v1/checkout', {
        cookie: cookieOf(add),
        body: checkoutBody('cod'),
        headers: idem(),
      })
    ).json<{ number: string }>();
    const [order] = await handle.db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.number, placed.number));
    await handle.db
      .update(orderLines)
      .set({ status: 'shipped' })
      .where(eq(orderLines.orderId, order!.id));

    const mine = (await call('GET', '/v1/account/reviews', { cookie: sid })).json<
      { productId: string; review: unknown }[]
    >();
    expect(mine.find((m) => m.productId === productId)?.review).toBeNull();
    const sent = await call('POST', '/v1/account/reviews', { cookie: sid, body: review });
    expect(sent.json()).toMatchObject({ status: 'pending' });
    const reviewId = sent.json<{ id: string }>().id;
    // Not visible before moderation.
    expect((await call('GET', `/v1/products/${productId}/reviews`)).json()).toMatchObject({
      total: 0,
      summary: null,
    });
    expect(
      (
        await call('POST', `/v1/admin/reviews/${reviewId}/moderate`, {
          body: { status: 'published', reply: 'Dziękujemy!' },
        })
      ).statusCode,
    ).toBe(200);
    const list = (await call('GET', `/v1/products/${productId}/reviews`)).json<{
      total: number;
      summary: { average: number; count: number };
      items: { verified: boolean; reply: string; variant: string }[];
    }>();
    expect(list.summary).toMatchObject({ average: 5, count: 1 });
    expect(list.items[0]).toMatchObject({ verified: true, reply: 'Dziękujemy!' });
    expect(list.items[0]?.variant).toContain('28 mm');
    const [slug] = await handle.db
      .select({ slug: productTranslations.slug })
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId))
      .limit(1);
    const product = (await call('GET', `/v1/products/${slug!.slug}?locale=pl`)).json<{
      rating: { count: number };
      atmosphere: { preset: string };
    }>();
    expect(product.rating.count).toBe(1);
    expect(product.atmosphere.preset).toBeTruthy();
    // Editing sends it back to moderation (one review per customer and product).
    const edited = await call('POST', '/v1/account/reviews', {
      cookie: sid,
      body: { ...review, rating: 4 },
    });
    expect(edited.json()).toMatchObject({ id: reviewId, status: 'pending' });
    expect((await call('GET', `/v1/products/${productId}/reviews`)).json()).toMatchObject({
      total: 0,
    });
  });

  it('search index and rate limits', async () => {
    const idx = (await call('GET', '/v1/search/index?locale=pl')).json<{
      documents: { name: string }[];
    }>();
    expect(idx.documents.length).toBe(10);
    const responses = [];
    for (let i = 0; i < 12; i++)
      responses.push(await call('POST', '/v1/cart/coupon', { body: { code: `NOPE${i}X` } }));
    expect(responses[0]!.json()).toMatchObject({ status: 422, code: 'coupon_invalid' });
    const limited = responses.find((r) => r.statusCode === 429);
    expect(limited?.json()).toMatchObject({ code: 'rate_limited' });
    expect(Number(limited?.headers['retry-after'])).toBeGreaterThan(0);
  });
});
