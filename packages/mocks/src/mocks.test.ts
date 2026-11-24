import {
  categoryDtoSchema,
  pageDtoSchema,
  problemSchema,
  productDetailDtoSchema,
  productListItemDtoSchema,
  reviewListSchema,
} from '@3dmini/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fixtures } from './fixtures.js';
import { MOCK_COUPON } from './handlers.js';
import { startMockServer } from './node.js';

const BASE = 'http://mock-api.test/v1';
const server = startMockServer({ baseUrl: BASE, sharedCart: true });
afterAll(() => {
  server.close();
});

const call = async (
  path: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {},
) => {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
  const text = await res.text();
  return { res, body: text ? (JSON.parse(text) as Record<string, unknown>) : null };
};

describe('fixtures match the contracts (re-record with scripts/record-mocks.mjs)', () => {
  it.each(['pl', 'en'] as const)('%s catalog', (locale) => {
    z.array(categoryDtoSchema).parse(fixtures.categories[locale]);
    z.array(productListItemDtoSchema).parse(fixtures.products[locale]);
    z.array(productDetailDtoSchema).parse(fixtures.productDetails[locale]);
    z.array(pageDtoSchema).parse(fixtures.pages[locale]);
    for (const list of Object.values(fixtures.reviews)) reviewListSchema.parse(list);
    expect(fixtures.pages[locale].some((p) => p.key === 'home')).toBe(true);
  });

  it('dynamic samples keep the shape the simulation reproduces', () => {
    expect(Object.keys(fixtures.cartSample).sort()).toEqual([
      'countryCode',
      'couponCode',
      'currency',
      'freeShippingThresholdMinor',
      'lines',
      'pricing',
      'problems',
    ]);
    expect(fixtures.orderSample.lines.length).toBeGreaterThan(0);
  });
});

describe('handlers behave like the api', () => {
  beforeAll(async () => {
    await call('/cart/coupon', { method: 'DELETE' });
  });

  it('validates queries strictly (400 validation, like the api)', async () => {
    const { res, body } = await call('/products?locale=pl&price=1');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(problemSchema.parse(body).code).toBe('validation');
  });

  it('404s unknown products with a domain code', async () => {
    const { res, body } = await call('/products/nope?locale=pl');
    expect(res.status).toBe(404);
    expect(body).toMatchObject({ code: 'product_not_found' });
  });

  it('prices the cart with the real engine and applies the mock coupon', async () => {
    const variant = fixtures.productDetails.pl
      .flatMap((p) => p.variants)
      .find((v) => v.price && v.available > 0)!;
    const added = await call('/cart/lines', {
      method: 'POST',
      body: JSON.stringify({ variantId: variant.id, quantity: 2 }),
    });
    expect(added.res.status).toBe(200);
    const pricing = added.body!.pricing as { subtotalMinor: number; totalMinor: number };
    expect(pricing.subtotalMinor).toBe(variant.price!.current.amountMinor * 2);
    const bad = await call('/cart/coupon', {
      method: 'POST',
      body: JSON.stringify({ code: 'NOPE1' }),
    });
    expect(bad.body).toMatchObject({ status: 422, code: 'coupon_invalid' });
    const ok = await call('/cart/coupon', {
      method: 'POST',
      body: JSON.stringify({ code: MOCK_COUPON.code }),
    });
    expect((ok.body!.pricing as { discountMinor: number }).discountMinor).toBeGreaterThan(0);
  });

  it('requires an Idempotency-Key and replays checkout results', async () => {
    const order = {
      email: 'mock@example.com',
      address: {
        name: 'Jan',
        line1: 'ul. 1',
        city: 'Warszawa',
        postalCode: '00-001',
        countryCode: 'PL',
      },
      shippingMethod: fixtures.checkoutOptions.shipping.find((m) => !m.pickupPoint)!.id,
      paymentMethod: 'cod',
      consents: { terms: true, marketing: false },
      locale: 'pl',
    };
    const missing = await call('/checkout', { method: 'POST', body: JSON.stringify(order) });
    expect(missing.res.status).toBe(400);
    const key = crypto.randomUUID();
    const first = await call('/checkout', {
      method: 'POST',
      body: JSON.stringify(order),
      headers: { 'idempotency-key': key },
    });
    expect(first.res.status).toBe(201);
    const again = await call('/checkout', {
      method: 'POST',
      body: JSON.stringify(order),
      headers: { 'idempotency-key': key },
    });
    expect(again.body).toEqual(first.body);
    const { number, lookupToken } = first.body as { number: string; lookupToken: string };
    const view = await call(`/orders/${number}?t=${lookupToken}`);
    expect(view.body).toMatchObject({ number, status: 'awaiting_cod' });
    expect((await call(`/orders/${number}?t=wrong`)).res.status).toBe(404);
  });

  it('switches failure scenarios per request', async () => {
    const limited = await call('/categories?locale=pl', {
      headers: { 'x-mock-scenario': 'rate-limited' },
    });
    expect(limited.res.status).toBe(429);
    expect(limited.res.headers.get('retry-after')).toBe('30');
    const down = await call('/categories?locale=pl', {
      headers: { 'x-mock-scenario': 'server-error' },
    });
    expect(down.body).toMatchObject({ status: 500, code: 'internal' });
    await expect(
      fetch(`${BASE}/categories`, { headers: { 'x-mock-scenario': 'offline' } }),
    ).rejects.toThrow();
  });
});
