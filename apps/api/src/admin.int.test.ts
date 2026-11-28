import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createDb,
  outboxEvents,
  priceHistory,
  runMigrations,
  seedDemo,
  staffUsers,
  type DbHandle,
} from '@3dmini/db';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

let container: StartedPostgreSqlContainer;
let app: NestFastifyApplication;
let supportApp: NestFastifyApplication;
let handle: DbHandle;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (target: NestFastifyApplication, method: Method, url: string, payload?: unknown) =>
  target
    .getHttpAdapter()
    .getInstance()
    .inject({ method, url, ...(payload === undefined ? {} : { payload: payload as object }) });

function multipart(kind: string, filename: string, data: Buffer) {
  const boundary = '----3dminiTestBoundary';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n`),
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Smallest valid GLB: header + JSON chunk (asset version 2.0). */
function tinyGlb(): Buffer {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' } }).padEnd(28, ' '));
  const header = Buffer.alloc(12);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(json.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length, 8);
  return Buffer.concat([header, chunkHeader, json]);
}

const productInput = (categoryId: string, key: string, status = 'draft') => ({
  key,
  categoryId,
  productType: 'single',
  availability: 'in_stock',
  status,
  partCount: 3,
  assemblyRequired: true,
  editionSize: null,
  craftSpecs: { printer: 'Test printer', layerHeightMicrons: 25 },
  translations: {
    pl: { name: 'Testowy rycerz', slug: `${key}-pl`, description: 'Opis' },
    en: { name: 'Test knight', slug: `${key}-en`, description: 'Description' },
  },
});

let categoryId = '';

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  handle = createDb(url, { max: 4 });
  await runMigrations(handle.db);
  await seedDemo(handle.db);
  await handle.db
    .insert(staffUsers)
    .values({ email: 'support@test.local', displayName: 'Support', role: 'support' });
  const mediaDir = mkdtempSync(join(tmpdir(), '3dmini-media-'));
  app = await createApp(loadEnv({ DATABASE_URL: url, LOG_LEVEL: 'warn', MEDIA_DIR: mediaDir }));
  supportApp = await createApp(
    loadEnv({
      DATABASE_URL: url,
      LOG_LEVEL: 'warn',
      MEDIA_DIR: mediaDir,
      ADMIN_DEV_EMAIL: 'support@test.local',
    }),
  );
  for (const a of [app, supportApp]) {
    await a.init();
    await a.getHttpAdapter().getInstance().ready();
  }
  const cats = (await call(app, 'GET', '/v1/admin/categories')).json<
    { id: string; key: string }[]
  >();
  categoryId = cats.find((c) => c.key === 'medieval')!.id;
});

afterAll(async () => {
  await app.close();
  await supportApp.close();
  await handle.close();
  await container.stop();
});

describe('admin catalog CRUD (S1)', () => {
  it('keeps the edition size of a limited edition and requires it', async () => {
    const base = { ...productInput(categoryId, 'limited-rt'), productType: 'limited' };
    const missing = await call(app, 'POST', '/v1/admin/products', base);
    expect(missing.statusCode).toBe(400);
    expect(missing.json<{ errors: { path: string }[] }>().errors[0]?.path).toBe('editionSize');

    const created = await call(app, 'POST', '/v1/admin/products', {
      ...base,
      editionSize: 150,
      craftSpecs: { postProcessing: ['Mycie w IPA', 'Utwardzanie UV'] },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json<{ id: string }>().id;
    const read = (await call(app, 'GET', `/v1/admin/products/${id}`)).json<{
      editionSize: number | null;
      craftSpecs: { postProcessing?: string[] };
    }>();
    expect(read.editionSize).toBe(150);
    expect(read.craftSpecs.postProcessing).toEqual(['Mycie w IPA', 'Utwardzanie UV']);
    await call(app, 'DELETE', `/v1/admin/products/${id}`);
  });

  it('rejects a category theme below WCAG AA', async () => {
    const res = await call(app, 'POST', '/v1/admin/categories', {
      key: 'low-contrast',
      theme: {
        bg: '#FFFFFF',
        surface: '#FFFFFF',
        ink: '#EEEEEE',
        'ink-muted': '#EEEEEE',
        line: '#EEEEEE',
        accent: '#EEEEEE',
        'accent-ink': '#FFFFFF',
      },
      translations: { pl: { name: 'A', slug: 'a-pl' }, en: { name: 'A', slug: 'a-en' } },
    });
    expect(res.statusCode).toBe(422);
  });

  it('creates a draft product that is visible in admin but not in the shop', async () => {
    const created = await call(
      app,
      'POST',
      '/v1/admin/products',
      productInput(categoryId, 'test-knight'),
    );
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();
    const detail = (await call(app, 'GET', `/v1/admin/products/${id}`)).json<{
      status: string;
      translations: { pl: { name: string } };
    }>();
    expect(detail).toMatchObject({
      status: 'draft',
      translations: { pl: { name: 'Testowy rycerz' } },
    });
    expect((await call(app, 'GET', '/v1/products/test-knight-pl?locale=pl')).statusCode).toBe(404);
    expect(
      (await call(app, 'POST', '/v1/admin/products', productInput(categoryId, 'test-knight')))
        .statusCode,
    ).toBe(409);
  });

  it('variants, prices (Omnibus history + outbox) and stock with reason codes', async () => {
    const { id } = (
      await call(
        app,
        'POST',
        '/v1/admin/products',
        productInput(categoryId, 'priced-knight', 'active'),
      )
    ).json<{ id: string }>();
    const variant = await call(app, 'POST', `/v1/admin/products/${id}/variants`, {
      sku: 'PRICED-KNIGHT-32-U',
      scaleMm: 32,
      finish: 'unpainted',
    });
    expect(variant.statusCode).toBe(201);
    const variantId = variant.json<{ id: string }>().id;
    expect(
      (
        await call(app, 'POST', `/v1/admin/products/${id}/variants`, {
          sku: 'BAD',
          scaleMm: 33,
          finish: 'unpainted',
        })
      ).statusCode,
    ).toBe(400);

    expect(
      (
        await call(app, 'PUT', `/v1/admin/variants/${variantId}/prices`, {
          PLN: { amountMinor: 5000, compareAtMinor: 4000 },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call(app, 'PUT', `/v1/admin/variants/${variantId}/prices`, {
          PLN: { amountMinor: 5900, compareAtMinor: null },
          EUR: { amountMinor: 1400, compareAtMinor: null },
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await call(app, 'PUT', `/v1/admin/variants/${variantId}/prices`, {
          PLN: { amountMinor: 4900, compareAtMinor: 5900 },
        })
      ).statusCode,
    ).toBe(204);
    const history = await handle.db
      .select()
      .from(priceHistory)
      .where(eq(priceHistory.variantId, variantId));
    expect(history.map((h) => h.amountMinor).sort()).toEqual([1400, 4900, 5900]);
    const events = await handle.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, variantId));
    expect(events.filter((e) => e.type === 'pricing.price_changed')).toHaveLength(3);

    expect(
      (
        await call(app, 'POST', `/v1/admin/variants/${variantId}/stock-adjustments`, {
          delta: -1,
          reason: 'correction',
        })
      ).statusCode,
    ).toBe(409);
    const received = await call(app, 'POST', `/v1/admin/variants/${variantId}/stock-adjustments`, {
      delta: 12,
      reason: 'received',
      note: 'batch 1',
    });
    expect(received.json()).toEqual({ onHand: 12 });
    const movements = (
      await call(app, 'GET', `/v1/admin/variants/${variantId}/stock-movements`)
    ).json<{ reason: string; onHandAfter: number }[]>();
    expect(movements[0]).toMatchObject({ reason: 'received', onHandAfter: 12 });

    const shop = (await call(app, 'GET', '/v1/products/priced-knight-pl?locale=pl')).json<{
      variants: { available: number; price: { current: { amountMinor: number } } }[];
    }>();
    expect(shop.variants[0]).toMatchObject({
      available: 12,
      price: { current: { amountMinor: 4900 } },
    });
  });

  it('deletes drafts but archives products that were active', async () => {
    const draft = (
      await call(app, 'POST', '/v1/admin/products', productInput(categoryId, 'to-delete'))
    ).json<{ id: string }>();
    expect((await call(app, 'DELETE', `/v1/admin/products/${draft.id}`)).json()).toEqual({
      result: 'deleted',
    });
    const active = (
      await call(
        app,
        'POST',
        '/v1/admin/products',
        productInput(categoryId, 'to-archive', 'active'),
      )
    ).json<{ id: string }>();
    expect((await call(app, 'DELETE', `/v1/admin/products/${active.id}`)).json()).toEqual({
      result: 'archived',
    });
  });

  it('uploads an image (re-encoded to WebP) and a GLB model, rejects fake models', async () => {
    const { id } = (
      await call(app, 'POST', '/v1/admin/products', productInput(categoryId, 'media-knight'))
    ).json<{ id: string }>();
    const png = await sharp({
      create: { width: 40, height: 50, channels: 3, background: '#888888' },
    })
      .png()
      .toBuffer();
    const img = multipart('poster', 'poster.png', png);
    const up = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: `/v1/admin/products/${id}/media`,
        payload: img.body,
        headers: { 'content-type': img.contentType },
      });
    expect(up.statusCode).toBe(201);
    const served = await call(app, 'GET', up.json<{ url: string }>().url.replace('/api/', '/v1/'));
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');

    const glb = multipart('glb', 'model.glb', tinyGlb());
    const model = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: `/v1/admin/products/${id}/media`,
        payload: glb.body,
        headers: { 'content-type': glb.contentType },
      });
    expect(model.statusCode).toBe(201);
    // ADR-0031: the source is private, the asset waits for the worker and is not public yet.
    const uploaded = model.json<{ id: string; url: string }>();
    const pending = await call(app, 'GET', uploaded.url.replace('/api/', '/v1/'));
    expect(pending.statusCode).toBe(404);
    const events = await handle.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, uploaded.id));
    expect(events.map((e) => e.type)).toEqual(['media.model_uploaded']);
    const fake = multipart(
      'glb',
      'model.glb',
      Buffer.from('not a model at all, definitely not glTF'),
    );
    const rejected = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: `/v1/admin/products/${id}/media`,
        payload: fake.body,
        headers: { 'content-type': fake.contentType },
      });
    expect(rejected.statusCode).toBe(422);
    const detail = (await call(app, 'GET', `/v1/admin/products/${id}`)).json<{
      media: { kind: string; status: string }[];
    }>();
    expect(detail.media.map((m) => m.kind).sort()).toEqual(['glb', 'poster']);
    expect(detail.media.find((m) => m.kind === 'glb')?.status).toBe('processing');
  });
});

describe('admin platform (S10)', () => {
  it('validates settings against the registry and cross-key rules', async () => {
    expect(
      (
        await call(app, 'PUT', '/v1/admin/settings/inventory.reservation_ttl_minutes', {
          value: 31,
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await call(app, 'PUT', '/v1/admin/settings/inventory.reservation_ttl_minutes', {
          value: 'x',
        })
      ).statusCode,
    ).toBe(422);
    const ok = await call(app, 'PUT', '/v1/admin/settings/inventory.reservation_ttl_minutes', {
      value: 45,
    });
    expect(ok.json()).toEqual({ version: 2 });
    expect(
      (await call(app, 'GET', '/v1/settings/public')).json<Record<string, unknown>>()[
        'inventory.reservation_ttl_minutes'
      ],
    ).toBe(45);
  });

  it('enables a market only with an EPR registration', async () => {
    expect(
      (await call(app, 'PUT', '/v1/admin/markets/DE', { enabled: true, eprRegistrationId: null }))
        .statusCode,
    ).toBe(422);
    expect(
      (
        await call(app, 'PUT', '/v1/admin/markets/DE', {
          enabled: true,
          eprRegistrationId: 'LUCID-DE-TEST',
        })
      ).statusCode,
    ).toBe(204);
    const enabled = (await call(app, 'GET', '/v1/markets')).json<{ countryCode: string }[]>();
    expect(enabled.map((m) => m.countryCode)).toContain('DE');
    expect(
      (await call(app, 'PUT', '/v1/admin/markets/PL', { enabled: false, eprRegistrationId: null }))
        .statusCode,
    ).toBe(422);
  });

  it('page builder: invalid blocks rejected, draft published to the shop', async () => {
    const page = await call(app, 'POST', '/v1/admin/pages', { key: 'about' });
    const pageId = page.json<{ id: string }>().id;
    expect(
      (
        await call(app, 'PUT', `/v1/admin/pages/${pageId}/draft/pl`, {
          blocks: [{ type: 'hero', title: 'x', html: '<b>' }],
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call(app, 'PUT', `/v1/admin/pages/${pageId}/draft/pl`, {
          blocks: [{ type: 'hero', title: 'O nas' }],
        })
      ).statusCode,
    ).toBe(200);
    expect((await call(app, 'GET', '/v1/pages/about?locale=pl')).statusCode).toBe(404);
    expect((await call(app, 'POST', `/v1/admin/pages/${pageId}/publish/pl`)).statusCode).toBe(204);
    expect(
      (await call(app, 'GET', '/v1/pages/about?locale=pl')).json<{ blocks: { title: string }[] }>()
        .blocks[0]!.title,
    ).toBe('O nas');
  });

  it('RBAC: support cannot edit the catalog or settings', async () => {
    expect(
      (
        await call(
          supportApp,
          'POST',
          '/v1/admin/products',
          productInput(categoryId, 'support-try'),
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (await call(supportApp, 'PUT', '/v1/admin/settings/brand.name', { value: 'x' })).statusCode,
    ).toBe(403);
    expect((await call(supportApp, 'GET', '/v1/admin/summary')).statusCode).toBe(200);
  });

  it('every change is in the audit log and the hash chain is intact', async () => {
    const audit = (await call(app, 'GET', '/v1/admin/audit?limit=200')).json<{
      items: { action: string }[];
      chainIntact: boolean;
    }>();
    expect(audit.chainIntact).toBe(true);
    const actions = new Set(audit.items.map((i) => i.action));
    for (const a of [
      'product.created',
      'variant.prices_set',
      'stock.adjusted',
      'setting.updated',
      'market.updated',
      'page.published',
      'media.uploaded',
    ]) {
      expect(actions, a).toContain(a);
    }
  });
});
