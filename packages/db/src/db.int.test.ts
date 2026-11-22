import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DbHandle, createDb } from './client.js';
import { runMigrations } from './migrate.js';
import * as s from './schema/index.js';
import { countPlaceholders, seedDemo } from './seed.js';

let container: StartedPostgreSqlContainer;
let handle: DbHandle;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17-alpine').start();
  handle = createDb(container.getConnectionUri(), { max: 30 });
  await runMigrations(handle.db);
});

afterAll(async () => {
  await handle.close();
  await container.stop();
});

describe('migrations + seed', () => {
  it('seeds the demo store once and is idempotent', async () => {
    const first = await seedDemo(handle.db);
    const second = await seedDemo(handle.db);
    expect(first.createdContent).toBe(true);
    expect(second.createdContent).toBe(false);
    expect(await handle.db.$count(s.products)).toBe(10);
    expect(await countPlaceholders(handle.db)).toEqual({ products: 10, categories: 4 });
    const enabled = await handle.db.select().from(s.markets).where(eq(s.markets.enabled, true));
    expect(enabled.map((m) => m.countryCode)).toEqual(['PL']);
  });

  it('audit log is append-only and hash-chained', async () => {
    await handle.db
      .insert(s.auditLogs)
      .values({ actorType: 'system', action: 'test.a', entity: 'x' });
    await handle.db
      .insert(s.auditLogs)
      .values({ actorType: 'system', action: 'test.b', entity: 'x' });
    const rows = await handle.db.select().from(s.auditLogs).orderBy(s.auditLogs.id);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.prevHash).toBe(rows[i - 1]!.hash);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.hash))).toBe(true);
    await expect(handle.db.update(s.auditLogs).set({ action: 'tampered' })).rejects.toThrow();
    await expect(handle.db.delete(s.auditLogs)).rejects.toThrow();
  });

  it('CHECK constraint makes overselling impossible', async () => {
    const [level] = await handle.db.select().from(s.inventoryLevels).limit(1);
    await expect(
      handle.db
        .update(s.inventoryLevels)
        .set({ reserved: level!.onHand + 1 })
        .where(eq(s.inventoryLevels.variantId, level!.variantId)),
    ).rejects.toThrow();
  });

  it('invariant: 100 parallel reservations for 5 units -> exactly 5 succeed (ADR-0010)', async () => {
    const [variant] = await handle.db.select({ id: s.variants.id }).from(s.variants).limit(1);
    const id = variant!.id;
    await handle.db
      .update(s.inventoryLevels)
      .set({ onHand: 5, reserved: 0 })
      .where(eq(s.inventoryLevels.variantId, id));
    const attempts = await Promise.all(
      Array.from({ length: 100 }, () =>
        handle.db.execute(sql`
          UPDATE inventory_levels SET reserved = reserved + 1
          WHERE variant_id = ${id} AND on_hand - reserved >= 1
          RETURNING reserved`),
      ),
    );
    const succeeded = attempts.filter((r) => r.rowCount === 1).length;
    const [after] = await handle.db
      .select()
      .from(s.inventoryLevels)
      .where(eq(s.inventoryLevels.variantId, id));
    expect(succeeded).toBe(5);
    expect(after).toMatchObject({ onHand: 5, reserved: 5 });
  });

  it('settings changes are broadcast with NOTIFY', async () => {
    const client = await handle.pool.connect();
    try {
      await client.query('LISTEN settings_changed');
      const received = new Promise<string>((resolve) =>
        client.once('notification', (n: { payload?: string }) => {
          resolve(n.payload ?? '');
        }),
      );
      await handle.db
        .update(s.platformSettings)
        .set({ value: 40, version: 2 })
        .where(eq(s.platformSettings.key, 'inventory.reservation_ttl_minutes'));
      expect(await received).toBe('inventory.reservation_ttl_minutes');
    } finally {
      client.release();
    }
  });
});
