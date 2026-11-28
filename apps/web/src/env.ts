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
 * Storefront env (ADR-0031), validated with @t3-oss/env-nextjs. Server-only: every value is read
 * by Server Components, route handlers or the proxy; reading one from a Client Component throws.
 * `instrumentation.ts` imports this module, so an invalid deploy fails at boot, not at the first
 * request. No NEXT_PUBLIC_ variables: public ids are passed to the client as props.
 */
const server = {
  APP_ENV: appEnvSchema,
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_INTERNAL_URL: httpUrlSchema.default('http://localhost:4000'),
  APP_URL: httpUrlSchema.default('http://localhost:3000'),
  SITE_INDEXABLE: z.enum(['true', 'false']).default('false'),
  BRAND_NAME: z.string().min(1).max(80).default('3dmini-store'),
  GOOGLE_SITE_VERIFICATION: z.string().max(200).optional(),
  BING_SITE_VERIFICATION: z.string().max(200).optional(),
  GTM_CONTAINER_ID: z
    .string()
    .regex(/^GTM-[A-Z0-9]+$/)
    .optional(),
  GA4_MEASUREMENT_ID: z
    .string()
    .regex(/^G-[A-Z0-9]+$/)
    .optional(),
  POSTHOG_KEY: z
    .string()
    .regex(/^phc_[A-Za-z0-9]+$/)
    .optional(),
  POSTHOG_HOST: z.url({ protocol: /^https$/ }).optional(),
  INDEXNOW_KEY: z
    .string()
    .regex(/^[A-Za-z0-9-]{8,128}$/)
    .optional(),
  /** Development only: MSW answers the api (refused in production). */
  API_MOCKING: z.enum(['0', '1']).default('0'),
};

assertNoPlaceholders(Object.keys(server));

export const env = createEnv({
  server,
  experimental__runtimeEnv: {},
  emptyStringAsUndefined: true,
  createFinalSchema: (shape) =>
    z.object(shape).superRefine((e, ctx) => {
      if (e.APP_ENV !== 'production') return;
      if (!e.APP_URL.startsWith('https://'))
        ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must be https in production' });
      if (e.API_MOCKING === '1')
        ctx.addIssue({ code: 'custom', path: ['API_MOCKING'], message: 'refused in production' });
      if (e.BRAND_NAME === '3dmini-store')
        ctx.addIssue({ code: 'custom', path: ['BRAND_NAME'], message: 'set the brand name' });
    }),
  onValidationError: (issues) => {
    throw new EnvValidationError(formatEnvIssues(issues));
  },
});
