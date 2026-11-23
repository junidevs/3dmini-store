import { describe, expect, it } from 'vitest';
import {
  formatMoneyInput,
  isoToWarsawLocal,
  parseMoneyInput,
  slugify,
  warsawLocalToIso,
} from './input.js';

describe('form inputs', () => {
  it('parses money without floats', () => {
    expect(parseMoneyInput('49,90')).toBe(4990);
    expect(parseMoneyInput('49.9')).toBe(4990);
    expect(parseMoneyInput('1 299')).toBe(129900);
    expect(parseMoneyInput('0,07')).toBe(7);
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('12,345')).toBeNull();
    expect(parseMoneyInput('-5')).toBeNull();
    expect(formatMoneyInput(4990)).toBe('49,90');
    expect(formatMoneyInput(7)).toBe('0,07');
  });
  it('converts Warsaw local time both ways across DST', () => {
    expect(warsawLocalToIso('2026-07-01T12:00')).toBe('2026-07-01T10:00:00.000Z');
    expect(warsawLocalToIso('2026-12-01T12:00')).toBe('2026-12-01T11:00:00.000Z');
    expect(isoToWarsawLocal('2026-07-01T10:00:00.000Z')).toBe('2026-07-01T12:00');
    expect(warsawLocalToIso('nope')).toBeNull();
  });
  it('slugifies Polish names', () => {
    expect(slugify('Łucznik z długim łukiem')).toBe('lucznik-z-dlugim-lukiem');
    expect(slugify('  Smok -- Skalny! ')).toBe('smok-skalny');
  });
});
