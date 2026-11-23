import { allocateProportionally, divRoundHalfEven } from '../money.js';
import type { Currency } from '../money.js';

/**
 * Pure pricing engine (ADR-0020, MASTER_PROMPT zero-trust pricing). Inputs come from the
 * database only (catalog prices, settings, coupon rows); the client sends ids and quantities.
 * EU B2C: unit prices are gross. VAT is computed per line on the discounted line total.
 */
export interface PricingLineInput {
  variantId: string;
  quantity: number;
  unitGrossMinor: number;
  vatRateBp: number;
}

export interface CouponRule {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  currency: Currency | null;
  minSubtotalMinor: number | null;
}

export interface PricingInput {
  currency: Currency;
  lines: PricingLineInput[];
  coupon?: CouponRule | null;
  shippingMinor: number;
  freeShippingThresholdMinor?: number | null;
  codFeeMinor?: number;
  /** exempt = art. 113: VAT 0 on every line. */
  taxRegime: 'vat_active' | 'exempt';
  shippingVatRateBp?: number;
}

export interface PricedLine {
  variantId: string;
  quantity: number;
  unitGrossMinor: number;
  lineGrossMinor: number;
  discountMinor: number;
  totalMinor: number;
  vatRateBp: number;
  vatMinor: number;
}

export interface PricingResult {
  currency: Currency;
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  couponApplied: string | null;
  couponRejected: string | null;
  shippingMinor: number;
  freeShipping: boolean;
  remainingToFreeShippingMinor: number | null;
  codFeeMinor: number;
  vatMinor: number;
  totalMinor: number;
}

function vatOf(grossMinor: number, rateBp: number): number {
  if (rateBp === 0 || grossMinor === 0) return 0;
  return Number(divRoundHalfEven(BigInt(grossMinor) * BigInt(rateBp), 10000n + BigInt(rateBp)));
}

export function priceCart(input: PricingInput): PricingResult {
  for (const l of input.lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1)
      throw new RangeError('quantity must be a positive integer');
    if (!Number.isSafeInteger(l.unitGrossMinor) || l.unitGrossMinor < 0)
      throw new RangeError('invalid unit price');
  }
  const gross = input.lines.map((l) => l.unitGrossMinor * l.quantity);
  const subtotal = gross.reduce((a, b) => a + b, 0);

  let discount = 0;
  let couponApplied: string | null = null;
  let couponRejected: string | null = null;
  const c = input.coupon;
  if (c) {
    if (c.currency && c.currency !== input.currency && c.kind === 'fixed')
      couponRejected = 'currency';
    else if (c.minSubtotalMinor !== null && subtotal < c.minSubtotalMinor)
      couponRejected = 'min_subtotal';
    else {
      discount =
        c.kind === 'percent'
          ? Number(divRoundHalfEven(BigInt(subtotal) * BigInt(c.value), 100n))
          : Math.min(c.value, subtotal);
      couponApplied = c.code;
    }
  }
  const allocation = allocateProportionally(discount, gross);
  const regimeRate = (rate: number) => (input.taxRegime === 'exempt' ? 0 : rate);
  const lines: PricedLine[] = input.lines.map((l, i) => {
    const lineGross = gross[i] ?? 0;
    const lineDiscount = allocation[i] ?? 0;
    const total = lineGross - lineDiscount;
    const rate = regimeRate(l.vatRateBp);
    return {
      variantId: l.variantId,
      quantity: l.quantity,
      unitGrossMinor: l.unitGrossMinor,
      lineGrossMinor: lineGross,
      discountMinor: lineDiscount,
      totalMinor: total,
      vatRateBp: rate,
      vatMinor: vatOf(total, rate),
    };
  });
  const afterDiscount = subtotal - discount;
  const threshold = input.freeShippingThresholdMinor ?? null;
  const freeShipping = threshold !== null && afterDiscount >= threshold && input.lines.length > 0;
  const shipping = input.lines.length === 0 || freeShipping ? 0 : input.shippingMinor;
  const codFee = input.codFeeMinor ?? 0;
  const shippingRate = regimeRate(input.shippingVatRateBp ?? 2300);
  const vat = lines.reduce((a, l) => a + l.vatMinor, 0) + vatOf(shipping + codFee, shippingRate);
  return {
    currency: input.currency,
    lines,
    subtotalMinor: subtotal,
    discountMinor: discount,
    couponApplied,
    couponRejected,
    shippingMinor: shipping,
    freeShipping,
    remainingToFreeShippingMinor:
      threshold === null ? null : Math.max(0, threshold - afterDiscount),
    codFeeMinor: codFee,
    vatMinor: vat,
    totalMinor: afterDiscount + shipping + codFee,
  };
}
