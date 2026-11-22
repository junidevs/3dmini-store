import { z } from 'zod';

/**
 * Server-driven page blocks (ADR-0014). Text fields are plain text, never HTML.
 */
const text = (max: number) => z.string().max(max);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);
/** Internal paths only: must start with a single "/" (no protocol-relative "//host", no "\"). */
const internalPath = z
  .string()
  .regex(/^\/(?![/\\])[^\s\\]*$/)
  .max(300);
const ctaSchema = z.object({ label: text(60), href: internalPath }).strict();

export const heroBlockSchema = z
  .object({
    type: z.literal('hero'),
    eyebrow: text(60).optional(),
    title: text(120),
    body: text(400).optional(),
    cta: ctaSchema.optional(),
    mediaId: z.uuid().optional(),
  })
  .strict();

export const productGridBlockSchema = z
  .object({
    type: z.literal('product-grid'),
    title: text(120).optional(),
    query: z
      .object({
        categorySlug: slug.optional(),
        limit: z.number().int().min(1).max(24).default(8),
        sort: z.enum(['newest', 'position']).default('position'),
      })
      .strict(),
  })
  .strict();

export const showcase3dBlockSchema = z
  .object({ type: z.literal('3d-showcase'), title: text(120), productSlug: slug })
  .strict();

export const storyBlockSchema = z
  .object({
    type: z.literal('story'),
    title: text(120),
    paragraphs: z.array(text(1200)).min(1).max(8),
  })
  .strict();

export const countdownBlockSchema = z
  .object({
    type: z.literal('countdown'),
    title: text(120),
    endsAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export const faqBlockSchema = z
  .object({
    type: z.literal('faq'),
    title: text(120).optional(),
    items: z
      .array(z.object({ q: text(200), a: text(1200) }).strict())
      .min(1)
      .max(30),
  })
  .strict();

export const galleryBlockSchema = z
  .object({
    type: z.literal('gallery'),
    title: text(120).optional(),
    mediaIds: z.array(z.uuid()).min(1).max(24),
  })
  .strict();

export const craftSpecsBlockSchema = z
  .object({ type: z.literal('craft-specs'), productSlug: slug })
  .strict();

export const blockSchema = z.discriminatedUnion('type', [
  heroBlockSchema,
  productGridBlockSchema,
  showcase3dBlockSchema,
  storyBlockSchema,
  countdownBlockSchema,
  faqBlockSchema,
  galleryBlockSchema,
  craftSpecsBlockSchema,
]);
export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block['type'];

export const pageBlocksSchema = z.array(blockSchema).max(40);

/**
 * Parses stored blocks leniently on read: invalid or unknown blocks are dropped and reported,
 * so a bad block never breaks a published page.
 */
export function parseBlocksLenient(raw: unknown): { blocks: Block[]; rejected: number } {
  if (!Array.isArray(raw)) return { blocks: [], rejected: 0 };
  const blocks: Block[] = [];
  let rejected = 0;
  for (const item of raw.slice(0, 40)) {
    const parsed = blockSchema.safeParse(item);
    if (parsed.success) blocks.push(parsed.data);
    else rejected += 1;
  }
  return { blocks, rejected };
}
