import { z } from 'zod';
import { currencySchema } from './money.js';

export const LOCALES = ['pl', 'en'] as const;
export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;
export const DEFAULT_LOCALE: Locale = 'pl';

export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/, 'ISO 3166-1 alpha-2 code');
export type CountryCode = z.infer<typeof countryCodeSchema>;

/** Fallback when geo-IP country is unknown or not enabled (ADR-0002). */
export const DEFAULT_COUNTRY: CountryCode = 'PL';
export const MARKET_COOKIE = 'market';

export const marketSchema = z
  .object({ countryCode: countryCodeSchema, currency: currencySchema, enabled: z.boolean() })
  .strict();
export type Market = z.infer<typeof marketSchema>;

/**
 * Resolves the market for a request: explicit choice (cookie/query) first, then geo-IP, then PL.
 * Only enabled markets are ever returned, so the client cannot force a disabled currency.
 */
export function resolveMarket(
  enabled: readonly Market[],
  candidates: readonly (string | null | undefined)[],
): Market {
  for (const candidate of candidates) {
    const code = candidate?.trim().toUpperCase();
    if (!code) continue;
    const match = enabled.find((m) => m.enabled && m.countryCode === code);
    if (match) return match;
  }
  const fallback = enabled.find((m) => m.enabled && m.countryCode === DEFAULT_COUNTRY);
  const first = fallback ?? enabled.find((m) => m.enabled);
  if (!first) throw new Error('No enabled market configured');
  return first;
}
