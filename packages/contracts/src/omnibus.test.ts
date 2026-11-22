import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lowestPriorPrice } from './omnibus.js';

const day = 86_400_000;
const now = new Date('2026-11-23T12:00:00Z');
const ago = (d: number) => new Date(now.getTime() - d * day);

describe('lowestPriorPrice (Omnibus)', () => {
  it('returns the regular price before a sale', () => {
    expect(
      lowestPriorPrice(
        [
          { amountMinor: 5900, validFrom: ago(40) },
          { amountMinor: 4720, validFrom: ago(2) },
        ],
        now,
      ),
    ).toBe(5900);
  });

  it('includes a price that started before the window but was still in effect', () => {
    const history = [
      { amountMinor: 5000, validFrom: ago(100) },
      { amountMinor: 6000, validFrom: ago(20) },
      { amountMinor: 4500, validFrom: ago(1) },
    ];
    expect(lowestPriorPrice(history, now)).toBe(5000);
  });

  it('ignores prices that ended before the 30-day window', () => {
    const history = [
      { amountMinor: 1000, validFrom: ago(200) },
      { amountMinor: 6000, validFrom: ago(100) },
      { amountMinor: 4500, validFrom: ago(1) },
    ];
    expect(lowestPriorPrice(history, now)).toBe(6000);
  });

  it('returns null without history before the current price', () => {
    expect(lowestPriorPrice([{ amountMinor: 100, validFrom: ago(1) }], now)).toBeNull();
    expect(lowestPriorPrice([], now)).toBeNull();
  });

  it('ignores future-dated prices', () => {
    expect(
      lowestPriorPrice(
        [
          { amountMinor: 100, validFrom: ago(50) },
          { amountMinor: 1, validFrom: ago(-5) },
        ],
        now,
      ),
    ).toBeNull();
  });

  it('property: result is one of the prior prices', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            amountMinor: fc.integer({ min: 0, max: 1e7 }),
            d: fc.integer({ min: 0, max: 400 }),
          }),
          { maxLength: 20 },
        ),
        (rows) => {
          const history = rows.map((r) => ({ amountMinor: r.amountMinor, validFrom: ago(r.d) }));
          const result = lowestPriorPrice(history, now);
          if (result !== null) expect(history.map((h) => h.amountMinor)).toContain(result);
        },
      ),
    );
  });
});
