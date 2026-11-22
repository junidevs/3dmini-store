import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  char,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { updatedAt } from './_shared.js';
import { variants } from './catalog.js';
import { timestamp } from 'drizzle-orm/pg-core';

/** Bounded context: pricing (ADR-0020). Amounts are integer minor units. */
export const variantPrices = pgTable(
  'variant_prices',
  {
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    currency: char({ length: 3 }).notNull(),
    amountMinor: bigint({ mode: 'number' }).notNull(),
    compareAtMinor: bigint({ mode: 'number' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.variantId, t.currency] }),
    check('variant_prices_currency_valid', sql`${t.currency} in ('PLN','EUR','USD')`),
    check('variant_prices_amount_nonneg', sql`${t.amountMinor} >= 0`),
    check(
      'variant_prices_compare_at_gt_amount',
      sql`${t.compareAtMinor} is null or ${t.compareAtMinor} > ${t.amountMinor}`,
    ),
  ],
);

/** Omnibus price history: append-only, one row per change per currency. */
export const priceHistory = pgTable(
  'price_history',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    currency: char({ length: 3 }).notNull(),
    amountMinor: bigint({ mode: 'number' }).notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('price_history_lookup_idx').on(t.variantId, t.currency, t.validFrom)],
);

/** Versioned VAT rates (EU OSS table); rate in basis points (2300 = 23%). */
export const vatRates = pgTable(
  'vat_rates',
  {
    id: uuid().primaryKey().defaultRandom(),
    countryCode: char({ length: 2 }).notNull(),
    taxClass: text().notNull(),
    rateBp: integer().notNull(),
    validFrom: date().notNull(),
  },
  (t) => [
    unique().on(t.countryCode, t.taxClass, t.validFrom),
    check('vat_rates_range', sql`${t.rateBp} between 0 and 10000`),
  ],
);
