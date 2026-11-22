import { z } from 'zod';

/**
 * Money is always integer minor units + ISO currency (ADR-0020). Never use floats for amounts.
 */
export const CURRENCIES = ['PLN', 'EUR', 'USD'] as const;
export const currencySchema = z.enum(CURRENCIES);
export type Currency = z.infer<typeof currencySchema>;

/** Minor-unit exponent per currency (all supported currencies use 2). */
export const CURRENCY_EXPONENT: Record<Currency, number> = { PLN: 2, EUR: 2, USD: 2 };

export const moneySchema = z
  .object({
    amountMinor: z
      .number()
      .int()
      .refine(Number.isSafeInteger, 'amountMinor must be a safe integer'),
    currency: currencySchema,
  })
  .strict();
export type Money = z.infer<typeof moneySchema>;

export class CurrencyMismatchError extends Error {
  constructor(a: Currency, b: Currency) {
    super(`Currency mismatch: ${a} vs ${b}`);
    this.name = 'CurrencyMismatchError';
  }
}

function assertSafe(n: number): number {
  if (!Number.isSafeInteger(n)) throw new RangeError(`Amount out of safe integer range: ${n}`);
  return n;
}

export function money(amountMinor: number, currency: Currency): Money {
  return { amountMinor: assertSafe(amountMinor), currency };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
  return money(a.amountMinor - b.amountMinor, a.currency);
}

export function multiplyMoney(m: Money, quantity: number): Money {
  if (!Number.isInteger(quantity)) throw new RangeError('quantity must be an integer');
  return money(m.amountMinor * quantity, m.currency);
}

export function sumMoney(items: readonly Money[], currency: Currency): Money {
  return items.reduce((acc, m) => addMoney(acc, m), money(0, currency));
}

/**
 * Integer division rounded half to even (banker's rounding), on bigint to avoid overflow.
 */
export function divRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('division by zero');
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = n / d;
  const r = n % d;
  const twice = r * 2n;
  let result = q;
  if (twice > d || (twice === d && q % 2n === 1n)) result = q + 1n;
  return negative ? -result : result;
}

/**
 * Splits a gross amount into net + VAT for a rate in basis points (2300 = 23%).
 * vat = roundHalfEven(gross * rate / (10000 + rate)); net = gross - vat.
 */
export function splitGross(gross: Money, rateBp: number): { net: Money; vat: Money } {
  if (!Number.isInteger(rateBp) || rateBp < 0 || rateBp > 10000) {
    throw new RangeError('rateBp must be an integer between 0 and 10000');
  }
  const vat = Number(
    divRoundHalfEven(BigInt(gross.amountMinor) * BigInt(rateBp), 10000n + BigInt(rateBp)),
  );
  return { net: money(gross.amountMinor - vat, gross.currency), vat: money(vat, gross.currency) };
}

/**
 * Allocates an integer total across weights with the largest-remainder method.
 * The result always sums exactly to `total` (used for discount allocation across lines).
 */
export function allocateProportionally(total: number, weights: readonly number[]): number[] {
  assertSafe(total);
  if (weights.length === 0) return [];
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new RangeError('weights must be non-negative safe integers');
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) {
    const out = weights.map(() => 0);
    out[0] = total;
    return out;
  }
  const big = BigInt(total);
  const bigSum = BigInt(sum);
  const shares = weights.map((w, index) => {
    const exact = big * BigInt(w);
    return { index, base: exact / bigSum, remainder: exact % bigSum };
  });
  let left = big - shares.reduce((acc, s) => acc + s.base, 0n);
  const sign = left < 0n ? -1n : 1n;
  const order = [...shares].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  const result = shares.map((s) => s.base);
  for (const s of order) {
    if (left === 0n) break;
    result[s.index] = (result[s.index] ?? 0n) + sign;
    left -= sign;
  }
  return result.map(Number);
}

/** Formats money for display without converting the amount through a float. */
export function formatMoney(m: Money, locale: string): string {
  const exp = CURRENCY_EXPONENT[m.currency];
  const negative = m.amountMinor < 0;
  const abs = Math.abs(m.amountMinor)
    .toString()
    .padStart(exp + 1, '0');
  const decimal = `${negative ? '-' : ''}${abs.slice(0, -exp)}.${abs.slice(-exp)}`;
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: m.currency,
    minimumFractionDigits: exp,
    maximumFractionDigits: exp,
  });
  // Intl.NumberFormat accepts decimal strings exactly (ECMA-402 NumberFormat v3).
  return formatter.format(decimal as unknown as number);
}
