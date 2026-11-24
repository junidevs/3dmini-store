import { z } from 'zod';

/**
 * Stable, machine-readable error codes carried in `problem.code`. Clients translate these (the
 * English `detail` is for logs and developers); unknown codes fall back to the HTTP status.
 * Generic codes are set by the API for every problem; domain codes refine customer-facing ones.
 */
export const PROBLEM_CODES = [
  // generic (one per status class)
  'bad_request',
  'validation',
  'unauthorized',
  'forbidden',
  'not_found',
  'method_not_allowed',
  'conflict',
  'gone',
  'payload_too_large',
  'unsupported_media_type',
  'unprocessable',
  'rate_limited',
  'internal',
  'service_unavailable',
  // database constraint mapping
  'duplicate',
  'referenced',
  'rule_violation',
  'concurrent_update',
  // identity and account
  'sign_in_required',
  'bot_check_failed',
  'magic_link_invalid',
  'passkey_expired',
  'passkey_limit',
  'passkey_failed',
  'passkey_unknown',
  'account_not_found',
  'wishlist_full',
  'address_limit',
  'address_not_found',
  // catalog
  'product_not_found',
  'category_not_found',
  'page_not_found',
  'variant_unavailable',
  // cart and checkout
  'out_of_stock',
  'insufficient_stock',
  'edition_cap',
  'coupon_invalid',
  'coupon_unavailable',
  'checkout_disabled',
  'maintenance',
  'market_mismatch',
  'cart_invalid',
  'cod_unavailable',
  'payment_method_unavailable',
  // orders, payments, after-sales
  'order_not_found',
  'order_not_cancellable',
  'payment_not_found',
  'payment_not_pending',
  'payment_not_needed',
  'invoice_not_ready',
  'withdrawal_not_allowed',
  'claim_not_allowed',
  'claim_not_found',
  'claim_photo_limit',
  'claim_code_mismatch',
  'invalid_image',
  'invalid_file',
  // reviews
  'review_not_allowed',
  'review_exists',
] as const;
export const problemCodeSchema = z.enum(PROBLEM_CODES);
export type ProblemCode = z.infer<typeof problemCodeSchema>;

/** RFC 9457 problem details (+ `code`, + `retryAfter` seconds on 429/503). */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: problemCodeSchema.optional(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  retryAfter: z.number().int().positive().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type Problem = z.infer<typeof problemSchema>;

export const PROBLEM_BASE = 'https://errors.3dmini.invalid/';

/** Default code for an HTTP status (used when a handler did not set a domain code). */
export function codeForStatus(status: number): ProblemCode {
  switch (status) {
    case 400:
      return 'bad_request';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 405:
      return 'method_not_allowed';
    case 409:
      return 'conflict';
    case 410:
      return 'gone';
    case 413:
      return 'payload_too_large';
    case 415:
      return 'unsupported_media_type';
    case 422:
      return 'unprocessable';
    case 429:
      return 'rate_limited';
    case 503:
      return 'service_unavailable';
    default:
      return status >= 500 ? 'internal' : 'bad_request';
  }
}
