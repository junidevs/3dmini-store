import { z } from 'zod';

/**
 * Product reviews (ADR-0030). Only customers whose order with the product was shipped or
 * delivered can review it (verified purchase); every review is moderated before it is shown
 * (Omnibus / UCPD: the shop tells how reviews are verified and never shows unverified ones).
 */
export const REVIEW_STATUSES = ['pending', 'published', 'rejected'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Order line statuses after which the customer can review the product. */
export const REVIEWABLE_LINE_STATUSES = ['shipped', 'delivered'] as const;

export const reviewInputSchema = z
  .object({
    productId: z.uuid(),
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().max(120).default(''),
    body: z.string().trim().min(10).max(4000),
    /** Shown with the review ("Anna K."); defaults to the first name from the order. */
    displayName: z.string().trim().min(1).max(40),
    locale: z.enum(['pl', 'en']).default('pl'),
  })
  .strict();
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const reviewDtoSchema = z.object({
  id: z.uuid(),
  rating: z.number().int(),
  title: z.string(),
  body: z.string(),
  displayName: z.string(),
  locale: z.enum(['pl', 'en']),
  /** Variant bought ("32 mm · malowana"). */
  variant: z.string().nullable(),
  verified: z.literal(true),
  createdAt: z.string(),
  /** Public reply from the shop. */
  reply: z.string().nullable(),
});
export type ReviewDto = z.infer<typeof reviewDtoSchema>;

export const ratingSummarySchema = z.object({
  average: z.number(),
  count: z.number().int(),
  /** Counts for 5, 4, 3, 2, 1 stars. */
  distribution: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
});
export type RatingSummary = z.infer<typeof ratingSummarySchema>;

export const reviewListSchema = z.object({
  summary: ratingSummarySchema.nullable(),
  items: z.array(reviewDtoSchema),
  total: z.number().int(),
});
export type ReviewList = z.infer<typeof reviewListSchema>;

/** Account: products the customer bought and can (or did) review. */
export const reviewableItemSchema = z.object({
  productId: z.uuid(),
  slug: z.string(),
  name: z.string(),
  posterUrl: z.string().nullable(),
  orderNumber: z.string(),
  boughtAt: z.string(),
  review: z
    .object({
      rating: z.number().int(),
      title: z.string(),
      body: z.string(),
      status: z.enum(REVIEW_STATUSES),
    })
    .nullable(),
});
export type ReviewableItem = z.infer<typeof reviewableItemSchema>;

export const adminReviewModerationSchema = z
  .object({
    status: z.enum(['published', 'rejected']),
    reply: z.string().trim().max(2000).default(''),
    note: z.string().trim().max(500).default(''),
  })
  .strict();
export type AdminReviewModeration = z.infer<typeof adminReviewModerationSchema>;

/** Average to one decimal, as shown next to the stars. */
export function roundRating(sum: number, count: number): number {
  return count === 0 ? 0 : Math.round((sum / count) * 10) / 10;
}
