import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { estimateDelivery, isBusinessDay, polishHolidays } from './eta.js';
import {
  IllegalTransitionError,
  assertTransition,
  customerCanCancel,
  summarizeOrder,
} from './order-state.js';
import { priceCart } from './pricing.js';

const line = (unit: number, qty: number, rate = 2300) => ({
  variantId: `v${unit}-${qty}`,
  quantity: qty,
  unitGrossMinor: unit,
  vatRateBp: rate,
});

describe('priceCart', () => {
  it('computes gross totals, per-line VAT and free shipping', () => {
    const r = priceCart({
      currency: 'PLN',
      lines: [line(12300, 2)],
      shippingMinor: 1499,
      freeShippingThresholdMinor: 25000,
      taxRegime: 'vat_active',
    });
    expect(r.subtotalMinor).toBe(24600);
    expect(r.shippingMinor).toBe(1499);
    expect(r.remainingToFreeShippingMinor).toBe(400);
    expect(r.lines[0]!.vatMinor).toBe(4600);
    expect(r.totalMinor).toBe(24600 + 1499);
  });

  it('applies coupons, respects minimum and currency, exempt regime has no VAT', () => {
    const coupon = {
      code: 'DROP10',
      kind: 'percent' as const,
      value: 10,
      currency: null,
      minSubtotalMinor: 10000,
    };
    const r = priceCart({
      currency: 'PLN',
      lines: [line(5000, 3)],
      coupon,
      shippingMinor: 0,
      taxRegime: 'exempt',
    });
    expect(r.discountMinor).toBe(1500);
    expect(r.vatMinor).toBe(0);
    const low = priceCart({
      currency: 'PLN',
      lines: [line(5000, 1)],
      coupon,
      shippingMinor: 0,
      taxRegime: 'vat_active',
    });
    expect(low.couponRejected).toBe('min_subtotal');
    const eur = priceCart({
      currency: 'EUR',
      lines: [line(5000, 1)],
      coupon: { ...coupon, kind: 'fixed', currency: 'PLN', minSubtotalMinor: null },
      shippingMinor: 0,
      taxRegime: 'vat_active',
    });
    expect(eur.couponRejected).toBe('currency');
  });

  it('property: lines always sum to the total, nothing negative, fixed discount never exceeds subtotal', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            unit: fc.integer({ min: 0, max: 500_000 }),
            qty: fc.integer({ min: 1, max: 20 }),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        fc.integer({ min: 1, max: 2_000_000 }),
        fc.integer({ min: 0, max: 5000 }),
        fc.constantFrom('PLN', 'EUR', 'USD'),
        (rows, fixed, shipping, currency) => {
          const r = priceCart({
            currency,
            lines: rows.map((x) => line(x.unit, x.qty)),
            coupon: {
              code: 'X',
              kind: 'fixed',
              value: fixed,
              currency: null,
              minSubtotalMinor: null,
            },
            shippingMinor: shipping,
            taxRegime: 'vat_active',
          });
          const linesTotal = r.lines.reduce((a, l) => a + l.totalMinor, 0);
          expect(linesTotal).toBe(r.subtotalMinor - r.discountMinor);
          expect(r.totalMinor).toBe(linesTotal + r.shippingMinor + r.codFeeMinor);
          expect(r.discountMinor).toBeLessThanOrEqual(r.subtotalMinor);
          expect(
            r.lines.every(
              (l) => l.totalMinor >= 0 && l.vatMinor >= 0 && l.vatMinor <= l.totalMinor,
            ),
          ).toBe(true);
        },
      ),
    );
  });
});

describe('order line state machine', () => {
  it('allows the happy path and rejects illegal jumps', () => {
    for (const [a, b] of [
      ['pending_payment', 'paid'],
      ['paid', 'in_production'],
      ['in_production', 'quality_check'],
      ['quality_check', 'packing'],
      ['packing', 'ready_to_ship'],
      ['ready_to_ship', 'shipped'],
      ['shipped', 'delivered'],
    ] as const) {
      expect(() => {
        assertTransition(a, b);
      }).not.toThrow();
    }
    expect(() => {
      assertTransition('pending_payment', 'shipped');
    }).toThrow(IllegalTransitionError);
    expect(() => {
      assertTransition('cancelled', 'paid');
    }).toThrow(IllegalTransitionError);
    expect(() => {
      assertTransition('delivered', 'in_production');
    }).toThrow(IllegalTransitionError);
  });
  it('self-cancel only before production; summary is the least advanced live line', () => {
    expect(customerCanCancel(['paid', 'paid'])).toBe(true);
    expect(customerCanCancel(['paid', 'in_production'])).toBe(false);
    expect(summarizeOrder(['shipped', 'packing', 'cancelled'])).toBe('packing');
    expect(summarizeOrder(['cancelled'])).toBe('cancelled');
  });
});

describe('ETA engine', () => {
  it('knows Polish holidays including Easter Monday and Corpus Christi 2026', () => {
    const h = polishHolidays(2026);
    expect(h.has('2026-04-06')).toBe(true); // Easter Monday
    expect(h.has('2026-06-04')).toBe(true); // Corpus Christi
    expect(h.has('2026-12-24')).toBe(true);
    expect(isBusinessDay(new Date('2026-11-11T00:00:00Z'))).toBe(false);
  });
  it('respects cut-off, weekends and holidays', () => {
    // Monday 2026-11-23 10:00 Warsaw, before 13:00 cut-off, in stock (1 day), courier 1-2 days
    const before = estimateDelivery({
      now: new Date('2026-11-23T09:00:00Z'),
      cutoff: '13:00',
      leadTimeDays: 1,
      transitMinDays: 1,
      transitMaxDays: 2,
    });
    expect(before).toEqual({ dispatch: '2026-11-23', from: '2026-11-24', to: '2026-11-25' });
    // Friday after cut-off -> dispatch Monday
    const friday = estimateDelivery({
      now: new Date('2026-11-27T15:00:00Z'),
      cutoff: '13:00',
      leadTimeDays: 1,
      transitMinDays: 1,
      transitMaxDays: 2,
    });
    expect(friday.dispatch).toBe('2026-11-30');
    // Before Christmas: 23.12 after cut-off skips 24-26.12 and the weekend
    const xmas = estimateDelivery({
      now: new Date('2026-12-23T14:00:00Z'),
      cutoff: '13:00',
      leadTimeDays: 1,
      transitMinDays: 1,
      transitMaxDays: 1,
    });
    expect(xmas.dispatch).toBe('2026-12-28');
  });
});
