import { describe, expect, it } from 'vitest';
import pl from '../../messages/pl.json' with { type: 'json' };
import { ApiError, NetworkError } from './client-api';
import { type ErrorTranslator, describeError } from './notify';

/** Minimal next-intl-like translator over the real Polish `errors` messages. */
function translator(): ErrorTranslator {
  const lookup = (key: string): unknown =>
    key
      .split('.')
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
        pl.errors,
      );
  const t = ((key: string, values?: Record<string, string | number>) => {
    const text = lookup(key);
    if (typeof text !== 'string') throw new Error(`missing ${key}`);
    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? ''));
  }) as ErrorTranslator;
  t.has = (key) => typeof lookup(key) === 'string';
  return t;
}
const te = translator();

describe('describeError', () => {
  it('prefers the translated domain code over the status', () => {
    expect(describeError(new ApiError(409, 'Out of stock', [], 'out_of_stock'), te).title).toBe(
      'Ten wariant właśnie się wyprzedał.',
    );
  });

  it('falls back to the status text for unknown codes and never shows English details', () => {
    const d = describeError(new ApiError(422, 'Some English detail', [], 'brand_new_code'), te);
    expect(d.title).toBe('Nie można wykonać tej operacji.');
    expect(JSON.stringify(d)).not.toContain('English');
  });

  it('collects field errors and says how many to fix', () => {
    const d = describeError(
      new ApiError(400, undefined, [{ path: 'email', message: 'Invalid email' }], 'validation'),
      te,
    );
    expect(d.fields).toEqual({ email: 'Invalid email' });
    expect(d.description).toBe('Popraw zaznaczone pola (1).');
  });

  it('tells when to retry after a rate limit', () => {
    expect(
      describeError(new ApiError(429, undefined, [], 'rate_limited', 30), te).description,
    ).toBe('Spróbuj ponownie za 30 s.');
  });

  it('maps transport failures and 5xx to friendly texts', () => {
    expect(describeError(new NetworkError(), te).title).toContain('Brak połączenia');
    expect(describeError(new ApiError(503, undefined), te).title).toContain('chwilowo niedostępny');
    expect(describeError(new ApiError(599, undefined), te).title).toContain('Błąd serwera');
    expect(describeError(new Error('boom'), te).title).toBe(pl.errors.generic);
  });

  it('has a Polish and English text for every problem code', async () => {
    const { PROBLEM_CODES } = await import('@3dmini/contracts');
    const en = (await import('../../messages/en.json', { with: { type: 'json' } })).default;
    const generic = new Set([
      'bad_request',
      'unauthorized',
      'forbidden',
      'not_found',
      'method_not_allowed',
      'conflict',
      'gone',
      'unsupported_media_type',
      'unprocessable',
      'internal',
      'service_unavailable',
      'referenced',
      'rule_violation',
    ]);
    for (const code of PROBLEM_CODES.filter((c) => !generic.has(c))) {
      expect(pl.errors.codes, code).toHaveProperty(code);
      expect(en.errors.codes, code).toHaveProperty(code);
    }
  });
});
