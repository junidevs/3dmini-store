import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  char,
  check,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './_shared.js';

/** Markets (ADR-0002/0021): country -> currency; enabled only with a valid EPR registration. */
export const markets = pgTable(
  'markets',
  {
    countryCode: char({ length: 2 }).primaryKey(),
    currency: char({ length: 3 }).notNull(),
    enabled: boolean().notNull().default(false),
    eprRegistrationId: text(),
    updatedAt: updatedAt(),
  },
  (t) => [check('markets_currency_valid', sql`${t.currency} in ('PLN','EUR','USD')`)],
);

/** Platform settings registry values (ADR-0015). Changes NOTIFY `settings_changed`. */
export const platformSettings = pgTable('platform_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  version: integer().notNull().default(1),
  updatedBy: uuid(),
  updatedAt: updatedAt(),
});

export const platformSettingVersions = pgTable('platform_setting_versions', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  key: text().notNull(),
  value: jsonb().notNull(),
  version: integer().notNull(),
  changedBy: uuid(),
  changedAt: createdAt(),
});

export const featureFlags = pgTable('feature_flags', {
  key: text().primaryKey(),
  enabled: boolean().notNull().default(false),
  rules: jsonb().notNull().default({}),
  description: text().notNull().default(''),
  updatedAt: updatedAt(),
});
