import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, tsNullable } from './_shared.js';

/** Bounded context: themes-and-pages (ADR-0014). Blocks are validated with Zod on write/read. */
export const pages = pgTable('pages', {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull().unique(),
  publishAt: tsNullable(),
  unpublishAt: tsNullable(),
  createdAt: createdAt(),
});

export const pageVersions = pgTable(
  'page_versions',
  {
    id: uuid().primaryKey().defaultRandom(),
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    version: integer().notNull(),
    status: text().notNull().default('draft'),
    blocks: jsonb().$type<unknown[]>().notNull().default([]),
    isPlaceholder: boolean().notNull().default(false),
    createdAt: createdAt(),
    publishedAt: tsNullable(),
  },
  (t) => [
    index('page_versions_lookup_idx').on(t.pageId, t.locale, t.status),
    check('page_versions_status_valid', sql`${t.status} in ('draft','published','archived')`),
  ],
);
