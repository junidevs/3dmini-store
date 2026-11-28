import { z } from 'zod';
import { atmospherePresetIdSchema, resolvedAtmosphereSchema } from '../atmosphere/index.js';
import { ratingSummarySchema } from '../reviews/index.js';
import { blockSchema } from '../blocks/index.js';
import { localeSchema } from '../market.js';
import { moneySchema } from '../money.js';
import { themeTokensSchema } from '../theme.js';

export const PRODUCT_TYPES = ['single', 'kit', 'bundle', 'base', 'spare_part', 'limited'] as const;
export const AVAILABILITY = ['in_stock', 'made_to_order', 'preorder'] as const;
export const SCALES_MM = [28, 32, 54, 75] as const;
export const FINISHES = ['unpainted', 'painted'] as const;

/** Page keys: 'home', 'category:<key>', 'legal:<key>'. */
export const pageKeySchema = z
  .string()
  .regex(/^[a-z0-9]+(?:[:-][a-z0-9]+)*$/)
  .max(120);

export const slugParamSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);

export const catalogQuerySchema = z
  .object({
    locale: localeSchema.default('pl'),
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .optional(),
  })
  .strict();

export const productListQuerySchema = catalogQuerySchema
  .extend({
    category: slugParamSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
    /** `position` = curated order (category, then product); `newest` = latest first. */
    sort: z.enum(['position', 'newest']).default('position'),
  })
  .strict();

export const mediaDtoSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['image', 'poster', 'turntable', 'glb', 'usdz']),
  url: z.string(),
  /** 3D models: lighter variant for phones / SD quality (ADR-0031); null when not optimised. */
  lowUrl: z.string().nullable().optional(),
  width: z.number().int(),
  height: z.number().int(),
  alt: z.string(),
  isPlaceholder: z.boolean(),
});

export const categoryDtoSchema = z.object({
  id: z.uuid(),
  /** Canonical, locale-independent key (used by page blocks and product-grid queries). */
  key: z.string(),
  /** Localized URL slug for the requested locale. */
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  theme: themeTokensSchema.nullable(),
  themeKey: z.string().nullable(),
  /** Atmosphere preset of the category (ADR-0029); null = neutral studio. */
  atmosphere: atmospherePresetIdSchema.nullable(),
  isPlaceholder: z.boolean(),
});
export type CategoryDto = z.infer<typeof categoryDtoSchema>;

export const priceDtoSchema = z.object({
  current: moneySchema,
  compareAt: moneySchema.nullable(),
  /** Omnibus: lowest price in the previous 30 days, shown when compareAt is set. */
  lowest30d: moneySchema.nullable(),
});

export const productListItemDtoSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  categoryKey: z.string(),
  productType: z.enum(PRODUCT_TYPES),
  availability: z.enum(AVAILABILITY),
  isLimited: z.boolean(),
  priceFrom: priceDtoSchema.nullable(),
  poster: mediaDtoSchema.nullable(),
  isPlaceholder: z.boolean(),
});
export type ProductListItemDto = z.infer<typeof productListItemDtoSchema>;

export const variantDtoSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  scaleMm: z.number().int(),
  finish: z.enum(FINISHES),
  price: priceDtoSchema.nullable(),
  available: z.number().int(),
});

export const craftSpecsSchema = z
  .object({
    printer: z.string().max(120).optional(),
    resin: z.string().max(120).optional(),
    layerHeightMicrons: z.number().int().min(10).max(200).optional(),
    postProcessing: z.array(z.string().max(120)).max(10).optional(),
  })
  .strict();
export type CraftSpecs = z.infer<typeof craftSpecsSchema>;

export const productDetailDtoSchema = productListItemDtoSchema.extend({
  description: z.string(),
  partCount: z.number().int(),
  assemblyRequired: z.boolean(),
  craftSpecs: craftSpecsSchema,
  media: z.array(mediaDtoSchema),
  variants: z.array(variantDtoSchema),
  category: categoryDtoSchema,
  /** Upcoming limited drop: visible with a countdown + waitlist, not purchasable yet. */
  dropAt: z.string().nullable(),
  /** Collection name ("Bestie Średniowiecza"), localized. */
  series: z.string().nullable(),
  editionSize: z.number().int().nullable(),
  /** Published verified reviews; null until the first one. */
  rating: ratingSummarySchema.nullable(),
  atmosphere: resolvedAtmosphereSchema,
});
export type ProductDetailDto = z.infer<typeof productDetailDtoSchema>;

export const pageDtoSchema = z.object({
  key: z.string(),
  locale: localeSchema,
  blocks: z.array(blockSchema),
  isPlaceholder: z.boolean(),
});
export type PageDto = z.infer<typeof pageDtoSchema>;

export const listResponse = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
  });
