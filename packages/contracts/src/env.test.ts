import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  EnvValidationError,
  appEnvSchema,
  createServerEnv,
  httpUrlSchema,
  parseEnv,
  refineStorageEnv,
  requireInProduction,
  storageEnvShape,
} from './env.js';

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

describe('createServerEnv', () => {
  const shape = {
    APP_ENV: appEnvSchema,
    PORT: z.coerce.number().int().default(4000),
    API_URL: httpUrlSchema.default('http://localhost:4000'),
    TOKEN: z.string().min(8).optional(),
    ...storageEnvShape,
  };
  const build = (source: Record<string, string | undefined>) =>
    createServerEnv(shape, {
      source,
      refine: (env, ctx) => {
        refineStorageEnv(env, ctx);
        requireInProduction(env, ctx, ['TOKEN']);
      },
    });

  it('applies defaults, treats empty strings as unset and freezes the result', () => {
    const env = build({ PORT: '', API_URL: 'https://shop.example/', TOKEN: '' });
    expect(env.PORT).toBe(4000);
    expect(env.API_URL).toBe('https://shop.example');
    expect(env.TOKEN).toBeUndefined();
    expect(Object.isFrozen(env)).toBe(true);
  });

  it('enforces production rules without echoing values', () => {
    try {
      build({
        APP_ENV: 'production',
        S3_SECRET_ACCESS_KEY: 'super-secret-value-that-must-not-leak',
      });
      expect.unreachable();
    } catch (error) {
      const issues = (error as EnvValidationError).issues.join('\n');
      expect(issues).toMatch(/STORAGE_DRIVER: must be s3 in production/);
      expect(issues).toMatch(/TOKEN: required in production/);
      expect(issues).not.toContain('super-secret');
    }
  });

  it('requires the full S3 configuration when the s3 driver is selected', () => {
    expect(() => build({ STORAGE_DRIVER: 's3', S3_BUCKET: 'media' })).toThrow(/S3_ENDPOINT/);
    const env = build({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com',
      S3_BUCKET: 'media',
      S3_ACCESS_KEY_ID: 'a'.repeat(32),
      S3_SECRET_ACCESS_KEY: 'b'.repeat(64),
    });
    expect(env.S3_REGION).toBe('auto');
  });

  it('refuses placeholders in production', () => {
    expect(() => build({ APP_ENV: 'production', TOKEN: '[XXXXX]' })).toThrow(/TOKEN is still/);
  });
});
