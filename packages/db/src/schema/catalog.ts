import type { CraftSpecs, ProductAtmosphere, ThemeTokens } from '@3dmini/contracts';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, tsNullable, updatedAt } from './_shared.js';

/** Bounded context: catalog (+ themes). Only the catalog module writes these tables. */
export const categories = pgTable(
  'categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    parentId: uuid().references((): AnyPgColumn => categories.id, { onDelete: 'restrict' }),
    position: integer().notNull().default(0),
    themeKey: text(),
    /** Atmosphere preset id (contracts ATMOSPHERE_PRESET_IDS, ADR-0029); null = neutral. */
    atmospherePreset: text(),
    publishAt: tsNullable(),
    unpublishAt: tsNullable(),
    isPlaceholder: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('categories_slug_format', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`)],
);

export const categoryTranslations = pgTable(
  'category_translations',
  {
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    name: text().notNull(),
    slug: text().notNull(),
    description: text(),
  },
  (t) => [primaryKey({ columns: [t.categoryId, t.locale] }), unique().on(t.locale, t.slug)],
);

export const categoryThemes = pgTable('category_themes', {
  categoryId: uuid()
    .primaryKey()
    .references(() => categories.id, { onDelete: 'cascade' }),
  tokens: jsonb().$type<ThemeTokens>().notNull(),
  updatedAt: updatedAt(),
});

export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    productType: text().notNull(),
    /** draft = admin only, active = sellable when inside the publish window, archived = hidden. */
    status: text().notNull().default('active'),
    availability: text().notNull().default('in_stock'),
    partCount: integer().notNull().default(1),
    assemblyRequired: boolean().notNull().default(false),
    editionSize: integer(),
    craftSpecs: jsonb().$type<CraftSpecs>().notNull().default({}),
    /** Atmosphere override (preset, colour, strength); null = category preset (ADR-0029). */
    atmosphere: jsonb().$type<ProductAtmosphere>(),
    position: integer().notNull().default(0),
    publishAt: tsNullable(),
    unpublishAt: tsNullable(),
    isPlaceholder: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('products_category_idx').on(t.categoryId, t.position),
    check(
      'products_type_valid',
      sql`${t.productType} in ('single','kit','bundle','base','spare_part','limited')`,
    ),
    check(
      'products_availability_valid',
      sql`${t.availability} in ('in_stock','made_to_order','preorder')`,
    ),
    check('products_status_valid', sql`${t.status} in ('draft','active','archived')`),
    check('products_part_count_positive', sql`${t.partCount} >= 1`),
    check('products_edition_size_positive', sql`${t.editionSize} is null or ${t.editionSize} > 0`),
  ],
);

export const productTranslations = pgTable(
  'product_translations',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    name: text().notNull(),
    slug: text().notNull(),
    description: text().notNull().default(''),
    /** Collection / series name shown under the product name. */
    series: text(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.locale] }), unique().on(t.locale, t.slug)],
);

export const variants = pgTable(
  'variants',
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text().notNull().unique(),
    scaleMm: integer().notNull(),
    finish: text().notNull(),
    taxClass: text().notNull().default('standard'),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('variants_product_idx').on(t.productId),
    check('variants_scale_valid', sql`${t.scaleMm} in (28, 32, 54, 75)`),
    check('variants_finish_valid', sql`${t.finish} in ('unpainted','painted')`),
  ],
);

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    url: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    altPl: text().notNull().default(''),
    altEn: text().notNull().default(''),
    /** Key in the StoragePort (local volume / R2); null for generated placeholders. */
    storageKey: text(),
    mime: text(),
    bytes: integer(),
    /** Dominant colour of an image (#RRGGBB), extracted on upload for the atmosphere tint. */
    dominantColor: text(),
    isPlaceholder: boolean().notNull().default(false),
    /**
     * 3D pipeline state (ADR-0031): uploads start `processing`, the worker writes the optimised
     * variants and sets `ready` (or `failed` with a reason). Only `ready` media are public.
     */
    status: text().notNull().default('ready'),
    /** Private original (never served); kept for re-processing with new budgets. */
    sourceKey: text(),
    /** Phone / SD variant of a 3D model (lower triangle and texture budget). */
    lowUrl: text(),
    lowStorageKey: text(),
    /** Optimisation report: triangles and bytes per variant (admin display only). */
    processing: jsonb().$type<{
      sourceTriangles: number;
      sourceBytes: number;
      high: { triangles: number; bytes: number; textureSize: number };
      low: { triangles: number; bytes: number; textureSize: number };
      finishedAt: string;
    }>(),
    processingError: text(),
    createdAt: createdAt(),
  },
  (t) => [
    check('media_kind_valid', sql`${t.kind} in ('image','poster','turntable','glb','usdz')`),
    check('media_status_valid', sql`${t.status} in ('processing','ready','failed')`),
  ],
);

export const productMedia = pgTable(
  'product_media',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    mediaId: uuid()
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
    position: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.mediaId] })],
);

/**
 * Anonymous product page views per day (no cookies, no identifiers - only a counter), used by
 * the admin "Trends" view. Written by the catalog module only.
 */
export const productViewsDaily = pgTable(
  'product_views_daily',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    day: date().notNull(),
    views: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.day] }), index('product_views_day_idx').on(t.day)],
);
