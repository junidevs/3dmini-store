#!/usr/bin/env node
// Records MSW fixtures from a running stack, so the mocks answer exactly like the real public
// /v1 API (same DTO shapes, ids, prices, slugs). Catalog reads are read-only; to capture the
// cart, summary and order shapes it places ONE cash-on-delivery order on a throw-away cart
// (local dev data only - never point API at production).
// Usage: node scripts/record-mocks.mjs   (API=http://127.0.0.1:4000)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.API ?? 'http://127.0.0.1:4000';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../packages/mocks/src/fixtures');
const LOCALES = ['pl', 'en'];
let cookie = '';

async function get(path) {
  const res = await fetch(`${API}/v1${path}`, { headers: cookie ? { cookie } : {} });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  return res.json();
}

async function send(method, path, body, extra = {}) {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra },
    body: JSON.stringify(body),
  });
  const set = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  if (set.length) cookie = set.join('; ');
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}`);
  return res.json();
}

const fixtures = {
  settings: await get('/settings/public'),
  markets: await get('/markets'),
  categories: {},
  products: {},
  productDetails: {},
  pages: {},
  searchIndex: {},
};

for (const locale of LOCALES) {
  fixtures.categories[locale] = await get(`/categories?locale=${locale}`);
  const list = await get(`/products?locale=${locale}&limit=100`);
  fixtures.products[locale] = list.items;
  fixtures.productDetails[locale] = [];
  for (const item of list.items)
    fixtures.productDetails[locale].push(await get(`/products/${item.slug}?locale=${locale}`));
  fixtures.pages[locale] = [await get(`/pages/home?locale=${locale}`)];
  for (const c of fixtures.categories[locale]) {
    const page = await get(`/pages/category:${c.key}?locale=${locale}`).catch(() => null);
    if (page) fixtures.pages[locale].push(page);
  }
  fixtures.searchIndex[locale] = await get(`/search/index?locale=${locale}`);
}
fixtures.reviews = {};
for (const p of fixtures.productDetails.pl)
  if (p.rating) fixtures.reviews[p.id] = await get(`/products/${p.id}/reviews?limit=10`);

// Dynamic endpoints: one real sample each, used as the shape reference for the simulation.
fixtures.checkoutOptions = await get('/checkout/options');
const buyable = fixtures.productDetails.pl
  .flatMap((p) => p.variants)
  .find((v) => v.price && v.available > 0);
if (buyable) {
  fixtures.cartSample = await send('POST', '/cart/lines', { variantId: buyable.id, quantity: 1 });
  const method = fixtures.checkoutOptions.shipping[0]?.id ?? '';
  fixtures.summarySample = await get(`/checkout/summary?shipping=${method}&cod=0`);
  const courier = fixtures.checkoutOptions.shipping.find((m) => !m.pickupPoint && m.codAllowed);
  const placed = await send(
    'POST',
    '/checkout',
    {
      email: 'mock-recorder@example.com',
      address: {
        name: 'Jan Testowy',
        line1: 'ul. Testowa 1',
        city: 'Warszawa',
        postalCode: '00-001',
        countryCode: 'PL',
      },
      shippingMethod: courier.id,
      paymentMethod: 'cod',
      consents: { terms: true, marketing: false },
      locale: 'pl',
    },
    { 'idempotency-key': crypto.randomUUID() },
  );
  fixtures.orderSample = await get(`/orders/${placed.number}?t=${placed.lookupToken}`);
  // The lookup token is a bearer secret for that local order: never commit the real one.
  fixtures.checkoutSample = { ...placed, lookupToken: 'mock-lookup-token-0000000000000000' };
}

mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries(fixtures))
  writeFileSync(join(OUT, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
console.log(`Recorded ${Object.keys(fixtures).length} fixtures from ${API} into ${OUT}`);
