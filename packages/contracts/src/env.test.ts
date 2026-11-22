import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, parseEnv } from './env.js';

const schema = z.object({ NODE_ENV: z.string(), STRIPE_SECRET_KEY: z.string().min(1) });

describe('parseEnv', () => {
  it('accepts placeholders outside production', () => {
    expect(
      parseEnv(schema, { NODE_ENV: 'development', STRIPE_SECRET_KEY: '[XXXXX]' }).STRIPE_SECRET_KEY,
    ).toBe('[XXXXX]');
  });

  it('refuses [XXXXX] in production without leaking values', () => {
    try {
      parseEnv(schema, {
        APP_ENV: 'production',
        NODE_ENV: 'production',
        STRIPE_SECRET_KEY: '[XXXXX]',
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues).toEqual(['STRIPE_SECRET_KEY is still [XXXXX]']);
    }
  });

  it('reports missing values', () => {
    expect(() => parseEnv(schema, { APP_ENV: 'production', NODE_ENV: 'production' })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
  });
});
