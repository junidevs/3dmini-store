import { sql } from 'drizzle-orm';
import {
  bigserial,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { updatedAt } from './_shared.js';
import { variants } from './catalog.js';

/** Bounded context: inventory (ADR-0010). The CHECK makes overselling impossible in SQL. */
export const inventoryLevels = pgTable(
  'inventory_levels',
  {
    variantId: uuid()
      .primaryKey()
      .references(() => variants.id, { onDelete: 'cascade' }),
    onHand: integer().notNull().default(0),
    reserved: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('inventory_on_hand_nonneg', sql`${t.onHand} >= 0`),
    check('inventory_reserved_bounds', sql`${t.reserved} >= 0 and ${t.reserved} <= ${t.onHand}`),
  ],
);

/** Every stock change with a reason code (SPEC: stock edits with reason codes). Append-only. */
export const STOCK_REASONS = [
  'received',
  'correction',
  'damaged',
  'returned',
  'production',
  'sold',
  'other',
] as const;

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    delta: integer().notNull(),
    onHandAfter: integer().notNull(),
    reason: text().notNull(),
    note: text(),
    actor: text().notNull(),
    reference: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('stock_movements_variant_idx').on(t.variantId, t.createdAt),
    check('stock_movements_delta_nonzero', sql`${t.delta} <> 0`),
    check(
      'stock_movements_reason_valid',
      sql`${t.reason} in ('received','correction','damaged','returned','production','sold','other')`,
    ),
  ],
);
