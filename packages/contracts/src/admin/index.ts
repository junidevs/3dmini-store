import { z } from 'zod';
import { pageBlocksSchema } from '../blocks/index.js';
import {
  AVAILABILITY,
  FINISHES,
  PRODUCT_TYPES,
  SCALES_MM,
  craftSpecsSchema,
} from '../catalog/index.js';
import { countryCodeSchema } from '../market.js';
import { currencySchema } from '../money.js';
import { atmospherePresetIdSchema, productAtmosphereSchema } from '../atmosphere/index.js';
import { themeTokensSchema } from '../theme.js';

/**
 * Admin input schemas (S1/S10). Every admin mutation is validated with these on the API
 * (strict: unknown keys rejected) and every change is written to the audit log.
 */
export const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;
export const STOCK_REASON_CODES = [
  'received',
  'correction',
  'damaged',
  'returned',
  'production',
  'other',
] as const;

const key = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase letters, digits and dashes')
  .max(120);
const nullableDate = z.iso.datetime({ offset: true }).nullable();

const translation = z
  .object({
    name: z.string().trim().min(1).max(160),
    slug: key,
    description: z.string().max(5000).default(''),
  })
  .strict();

export const adminTranslationsSchema = z.object({ pl: translation, en: translation }).strict();

const productTranslation = translation
  .extend({ series: z.string().trim().max(80).default('') })
  .strict();
export const adminProductTranslationsSchema = z
  .object({ pl: productTranslation, en: productTranslation })
  .strict();

export const adminCategoryInputSchema = z
  .object({
    key,
    position: z.number().int().min(0).max(10_000).default(0),
    themeKey: z.string().max(40).nullable().default(null),
    theme: themeTokensSchema.nullable().default(null),
    /** Atmosphere preset of the category's product pages (ADR-0029). */
    atmosphere: atmospherePresetIdSchema.nullable().default(null),
    publishAt: nullableDate.default(null),
    unpublishAt: nullableDate.default(null),
    isPlaceholder: z.boolean().default(false),
    translations: adminTranslationsSchema,
  })
  .strict();
export type AdminCategoryInput = z.infer<typeof adminCategoryInputSchema>;

export const adminProductInputSchema = z
  .object({
    key,
    categoryId: z.uuid(),
    productType: z.enum(PRODUCT_TYPES),
    availability: z.enum(AVAILABILITY),
    status: z.enum(PRODUCT_STATUSES),
    partCount: z.number().int().min(1).max(500),
    assemblyRequired: z.boolean(),
    editionSize: z.number().int().min(1).max(100_000).nullable(),
    craftSpecs: craftSpecsSchema,
    /** Per-product atmosphere override; null = the category preset. */
    atmosphere: productAtmosphereSchema.nullable().default(null),
    position: z.number().int().min(0).max(100_000).default(0),
    publishAt: nullableDate.default(null),
    unpublishAt: nullableDate.default(null),
    isPlaceholder: z.boolean().default(false),
    translations: adminProductTranslationsSchema,
  })
  .strict()
  .superRefine((p, ctx) => {
    // A numbered edition needs its size (certificates, "n / N"); other types ignore it.
    if (p.productType === 'limited' && p.editionSize === null)
      ctx.addIssue({
        code: 'custom',
        path: ['editionSize'],
        message: 'edition size is required for a limited edition',
      });
  });
export type AdminProductInput = z.infer<typeof adminProductInputSchema>;

export const adminVariantInputSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .regex(/^[A-Z0-9][A-Z0-9-]{1,63}$/, 'uppercase letters, digits and dashes'),
    scaleMm: z
      .number()
      .int()
      .refine(
        (v) => (SCALES_MM as readonly number[]).includes(v),
        'scale must be 28, 32, 54 or 75',
      ),
    finish: z.enum(FINISHES),
    taxClass: z.string().max(40).default('standard'),
    position: z.number().int().min(0).max(1000).default(0),
  })
  .strict();
export type AdminVariantInput = z.infer<typeof adminVariantInputSchema>;

const priceEntry = z
  .object({
    amountMinor: z.number().int().min(0).max(100_000_000),
    compareAtMinor: z.number().int().min(1).max(100_000_000).nullable(),
  })
  .strict()
  .refine((p) => p.compareAtMinor === null || p.compareAtMinor > p.amountMinor, {
    message: 'compare-at price must be higher than the price',
    path: ['compareAtMinor'],
  });

/** Gross price per currency (EU B2C) in minor units; a missing currency is not sold there. */
export const adminPricesInputSchema = z.partialRecord(currencySchema, priceEntry.nullable());
export type AdminPricesInput = z.infer<typeof adminPricesInputSchema>;

export const stockAdjustmentInputSchema = z
  .object({
    delta: z
      .number()
      .int()
      .min(-100_000)
      .max(100_000)
      .refine((d) => d !== 0, 'delta must not be 0'),
    reason: z.enum(STOCK_REASON_CODES),
    note: z.string().max(500).optional(),
  })
  .strict();
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentInputSchema>;

export const adminMediaUpdateSchema = z
  .object({
    altPl: z.string().max(300),
    altEn: z.string().max(300),
    position: z.number().int().min(0).max(1000),
    kind: z.enum(['image', 'poster', 'glb']),
  })
  .strict();

export const settingUpdateSchema = z.object({ value: z.unknown() }).strict();
export const flagUpdateSchema = z.object({ enabled: z.boolean() }).strict();
export const marketUpdateSchema = z
  .object({
    enabled: z.boolean(),
    eprRegistrationId: z.string().trim().max(120).nullable(),
  })
  .strict();

export const pageDraftInputSchema = z.object({ blocks: pageBlocksSchema }).strict();
export const pageCreateInputSchema = z
  .object({
    key: z
      .string()
      .regex(/^[a-z0-9]+(?:[:-][a-z0-9]+)*$/)
      .max(120),
  })
  .strict();

export const adminListQuerySchema = z
  .object({
    q: z.string().max(100).optional(),
    category: z.uuid().optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict();

export const auditQuerySchema = z
  .object({
    entity: z.string().max(60).optional(),
    entityId: z.string().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();

export const countryParamSchema = countryCodeSchema;
