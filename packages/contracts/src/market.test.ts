import { describe, expect, it } from 'vitest';
import { type Market, resolveMarket } from './market.js';

const markets: Market[] = [
  { countryCode: 'PL', currency: 'PLN', enabled: true },
  { countryCode: 'DE', currency: 'EUR', enabled: false },
  { countryCode: 'CZ', currency: 'EUR', enabled: true },
];

describe('resolveMarket', () => {
  it('uses the explicit choice when enabled', () => {
    expect(resolveMarket(markets, ['cz', 'PL']).countryCode).toBe('CZ');
  });
  it('ignores disabled markets and falls through to geo-IP, then PL', () => {
    expect(resolveMarket(markets, ['DE', undefined]).countryCode).toBe('PL');
    expect(resolveMarket(markets, [null, 'CZ']).countryCode).toBe('CZ');
    expect(resolveMarket(markets, ['XX', 'US']).currency).toBe('PLN');
  });
  it('throws when nothing is enabled', () => {
    expect(() => resolveMarket([], ['PL'])).toThrow();
  });
});
