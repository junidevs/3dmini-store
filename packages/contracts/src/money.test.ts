import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  CurrencyMismatchError,
  addMoney,
  allocateProportionally,
  divRoundHalfEven,
  formatMoney,
  money,
  moneySchema,
  splitGross,
} from './money.js';

describe('money', () => {
  it('rejects floats and unknown keys', () => {
    expect(moneySchema.safeParse({ amountMinor: 10.5, currency: 'PLN' }).success).toBe(false);
    expect(moneySchema.safeParse({ amountMinor: 10, currency: 'PLN', x: 1 }).success).toBe(false);
    expect(moneySchema.safeParse({ amountMinor: 10, currency: 'GBP' }).success).toBe(false);
  });

  it('refuses to add different currencies', () => {
    expect(() => addMoney(money(1, 'PLN'), money(1, 'EUR'))).toThrow(CurrencyMismatchError);
  });

  it('rounds half to even', () => {
    expect(divRoundHalfEven(5n, 2n)).toBe(2n);
    expect(divRoundHalfEven(7n, 2n)).toBe(4n);
    expect(divRoundHalfEven(-5n, 2n)).toBe(-2n);
    expect(divRoundHalfEven(10n, 3n)).toBe(3n);
  });

  it('splits 123.00 PLN gross at 23% into 100.00 net + 23.00 VAT', () => {
    const { net, vat } = splitGross(money(12300, 'PLN'), 2300);
    expect(net.amountMinor).toBe(10000);
    expect(vat.amountMinor).toBe(2300);
  });

  it('property: net + vat == gross for every currency and rate', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 10000 }),
        fc.constantFrom(...CURRENCIES),
        (gross, rate, currency) => {
          const { net, vat } = splitGross(money(gross, currency), rate);
          expect(net.amountMinor + vat.amountMinor).toBe(gross);
          expect(vat.amountMinor).toBeGreaterThanOrEqual(0);
          expect(net.amountMinor).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it('property: allocation always sums to the total and never goes negative', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 50 }),
        (total, weights) => {
          const parts = allocateProportionally(total, weights);
          expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
          expect(parts.every((p) => p >= 0)).toBe(true);
        },
      ),
    );
  });

  it('formats without float drift', () => {
    expect(formatMoney(money(1234567, 'PLN'), 'pl-PL').replace(/\s/g, ' ')).toBe('12 345,67 zł');
    expect(formatMoney(money(199999, 'PLN'), 'pl-PL').replace(/\s/g, ' ')).toBe('1999,99 zł'); // pl CLDR: no grouping below 5 digits
    expect(formatMoney(money(-5, 'PLN'), 'pl-PL').replace(/\s/g, ' ')).toBe('-0,05 zł');
    expect(formatMoney(money(5, 'EUR'), 'en-IE')).toBe('€0.05');
  });
});
