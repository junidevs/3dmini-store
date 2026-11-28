import { createDb, runMigrations, seedDemo } from '@3dmini/db';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

let container: StartedPostgreSqlContainer;
let app: NestFastifyApplication;
let accessApp: NestFastifyApplication;

const inject = (
  target: NestFastifyApplication,
  url: string,
  headers: Record<string, string> = {},
) => target.getHttpAdapter().getInstance().inject({ method: 'GET', url, headers });

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  const handle = createDb(url, { max: 2 });
  await runMigrations(handle.db);
  await seedDemo(handle.db);
  await handle.close();
  app = await createApp(loadEnv({ DATABASE_URL: url, LOG_LEVEL: 'warn' }));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  accessApp = await createApp(
    loadEnv({
      DATABASE_URL: url,
      LOG_LEVEL: 'warn',
      ADMIN_AUTH_MODE: 'cloudflare-access',
      CF_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
      CF_ACCESS_AUD: 'a1'.repeat(32),
    }),
  );
  await accessApp.init();
  await accessApp.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app.close();
  await accessApp.close();
  await container.stop();
});

describe('api', () => {
  it('health endpoints', async () => {
    expect((await inject(app, '/v1/health/live')).statusCode).toBe(200);
    const ready = await inject(app, '/v1/health/ready');
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toMatchObject({ status: 'ok', migrations: 8 });
  });

  it('lists products priced in PLN for the default market', async () => {
    const res = await inject(app, '/v1/products?locale=pl');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(10);
    expect(body.currency).toBe('PLN');
    for (const item of body.items) {
      if (item.priceFrom) expect(Number.isInteger(item.priceFrom.current.amountMinor)).toBe(true);
    }
  });

  it('never prices in a disabled market currency, even when asked', async () => {
    const res = await inject(app, '/v1/products?locale=en&country=DE', {
      'cf-ipcountry': 'DE',
      cookie: 'market=DE',
    });
    expect(res.json().currency).toBe('PLN');
  });

  it('rejects unknown query parameters with problem+json', async () => {
    const res = await inject(app, '/v1/products?locale=pl&price=1');
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ status: 400, title: 'Invalid request', code: 'validation' });
  });

  it('answers transport errors, unknown routes and domain errors with coded problems', async () => {
    const fastify = app.getHttpAdapter().getInstance();
    const send = (contentType: string, payload: string) =>
      fastify.inject({
        method: 'POST',
        url: '/v1/cart/lines',
        headers: { 'content-type': contentType },
        payload,
      });
    const broken = await send('application/json', '{bad');
    expect(broken.statusCode).toBe(400);
    expect(broken.headers['content-type']).toContain('application/problem+json');
    expect(broken.json()).toMatchObject({ code: 'bad_request', title: 'Bad Request' });
    expect((await send('application/xml', '<a/>')).json()).toMatchObject({
      status: 415,
      code: 'unsupported_media_type',
    });
    expect(
      (await send('application/json', JSON.stringify({ x: 'a'.repeat(70_000) }))).json(),
    ).toMatchObject({ status: 413, code: 'payload_too_large' });
    const missing = await inject(app, '/v1/definitely-not-a-route');
    expect(missing.json()).toMatchObject({ status: 404, code: 'not_found', title: 'Not Found' });
    const product = await inject(app, '/v1/products/nope-nope?locale=pl');
    expect(product.json()).toMatchObject({ status: 404, code: 'product_not_found' });
    expect(product.headers['cache-control']).toBe('no-store');
  });

  it('caps page size', async () => {
    expect((await inject(app, '/v1/products?limit=1000')).statusCode).toBe(400);
  });

  it('returns product detail with variants, stock and Omnibus lowest price on reductions', async () => {
    const res = await inject(app, '/v1/products/lucznik-z-dlugim-lukiem?locale=pl');
    expect(res.statusCode).toBe(200);
    interface V {
      price: {
        current: { amountMinor: number };
        compareAt: { amountMinor: number } | null;
        lowest30d: { amountMinor: number } | null;
      };
    }
    const product = res.json<{ category: { key: string }; variants: V[] }>();
    expect(product.category.key).toBe('medieval');
    const onSale = product.variants.find((v) => v.price.compareAt)!;
    expect(onSale.price.lowest30d!.amountMinor).toBe(onSale.price.compareAt!.amountMinor);
    expect(onSale.price.current.amountMinor).toBeLessThan(onSale.price.compareAt!.amountMinor);
  });

  it('counts anonymous product views (bots ignored) and ranks them in admin trends', async () => {
    const fastify = app.getHttpAdapter().getInstance();
    const view = (ua: string) =>
      fastify.inject({
        method: 'POST',
        url: '/v1/products/lucznik-z-dlugim-lukiem/view',
        headers: { 'user-agent': ua },
      });
    for (let i = 0; i < 3; i++) expect((await view('Mozilla/5.0 (iPhone)')).statusCode).toBe(204);
    expect((await view('Googlebot/2.1')).statusCode).toBe(204);
    const unknown = await fastify.inject({
      method: 'POST',
      url: '/v1/products/does-not-exist/view',
      headers: { 'user-agent': 'Mozilla/5.0' },
    });
    expect(unknown.statusCode).toBe(204);
    const trends = (await inject(app, '/v1/admin/trends?days=7')).json<{
      items: { key: string; views: number; changePct: number | null }[];
    }>();
    const top = trends.items[0]!;
    expect(top).toMatchObject({ views: 3, changePct: null });
    expect((await inject(app, '/v1/admin/trends?days=365')).statusCode).toBe(400);
  });

  it('rejects non-https supplier links on resins', async () => {
    const put = (buyUrl: string) =>
      app
        .getHttpAdapter()
        .getInstance()
        .inject({
          method: 'PUT',
          url: '/v1/admin/resins/new',
          headers: { 'content-type': 'application/json' },
          payload: {
            brand: 'T',
            name: 'Test',
            kind: 'standard',
            pricePerLiterMinor: 10000,
            stockMl: 100,
            lowStockMl: 500,
            buyUrl,
            active: true,
          },
        });
    expect((await put('javascript:alert(1)')).statusCode).toBe(400);
    expect((await put('https://shop.example/resin')).statusCode).toBeLessThan(300);
    const low = (await inject(app, '/v1/admin/low-resins')).json<{ buyUrl: string }[]>();
    expect(low.some((r) => r.buyUrl === 'https://shop.example/resin')).toBe(true);
  });

  it('serves localized slugs per locale', async () => {
    expect((await inject(app, '/v1/products/knight-of-the-order?locale=en')).statusCode).toBe(200);
    expect((await inject(app, '/v1/products/knight-of-the-order?locale=pl')).statusCode).toBe(404);
  });

  it('serves page blocks and themed categories', async () => {
    const page = await inject(app, '/v1/pages/home?locale=en');
    expect(page.json().blocks[0].type).toBe('hero');
    const drops = await inject(app, '/v1/categories/limitowane-dropy?locale=pl');
    expect(drops.json().theme.bg).toBe('#0D0F1A');
  });

  it('404s as problem+json', async () => {
    const res = await inject(app, '/v1/products/does-not-exist');
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('admin endpoints: open in dev mode, closed without a Cloudflare Access JWT', async () => {
    const dev = await inject(app, '/v1/admin/summary');
    expect(dev.json().launchChecklist).toMatchObject({ placeholderProducts: 10, ready: false });
    expect((await inject(accessApp, '/v1/admin/summary')).statusCode).toBe(401);
    expect(
      (
        await inject(accessApp, '/v1/admin/summary', {
          'cf-access-jwt-assertion': 'forged.jwt.token',
        })
      ).statusCode,
    ).toBe(401);
  });

  it('dev mode acts as the seeded staff user', async () => {
    expect((await inject(app, '/v1/admin/me')).json()).toMatchObject({
      email: 'seed@admin',
      role: 'owner',
      authMode: 'dev',
    });
  });

  it('public settings never expose private keys', async () => {
    const settings = (await inject(app, '/v1/settings/public')).json();
    expect(settings['tax.regime']).toBe('vat_active');
    expect(settings).not.toHaveProperty('drops.max_units_per_ip');
  });

  it('refuses dev admin auth in production', () => {
    expect(() => loadEnv({ APP_ENV: 'production', DATABASE_URL: 'postgres://x' })).toThrow(
      /ADMIN_AUTH_MODE/,
    );
  });
});
