import {
  EnvValidationError,
  appEnvSchema,
  assertNoPlaceholders,
  formatEnvIssues,
  httpUrlSchema,
} from '@3dmini/contracts';
import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

/**
 * Admin env (ADR-0031), validated with @t3-oss/env-nextjs; server-only (Client Components never
 * read it). Imported by `instrumentation.ts`, so a misconfigured deploy fails at boot.
 */
const server = {
  APP_ENV: appEnvSchema,
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_INTERNAL_URL: httpUrlSchema.default('http://localhost:4000'),
  /** Public storefront URL for "view in shop" links. */
  SHOP_PUBLIC_URL: httpUrlSchema.default('http://localhost:3000'),
};

assertNoPlaceholders(Object.keys(server));

export const env = createEnv({
  server,
  experimental__runtimeEnv: {},
  emptyStringAsUndefined: true,
  createFinalSchema: (shape) =>
    z.object(shape).superRefine((e, ctx) => {
      if (e.APP_ENV === 'production' && !e.SHOP_PUBLIC_URL.startsWith('https://'))
        ctx.addIssue({
          code: 'custom',
          path: ['SHOP_PUBLIC_URL'],
          message: 'must be https in production',
        });
    }),
  onValidationError: (issues) => {
    throw new EnvValidationError(formatEnvIssues(issues));
  },
});
