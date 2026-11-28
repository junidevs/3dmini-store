import {
  appEnvSchema,
  createServerEnv,
  databaseUrlSchema,
  httpUrlSchema,
  logLevelSchema,
  nodeEnvSchema,
  refineStorageEnv,
  requireInProduction,
  storageEnvShape,
} from '@3dmini/contracts';
import { z } from 'zod';

/** API env (ADR-0031): validated once at boot with @t3-oss/env-core; the app refuses to start. */
const shape = {
  NODE_ENV: nodeEnvSchema,
  APP_ENV: appEnvSchema,
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: databaseUrlSchema,
  LOG_LEVEL: logLevelSchema,
  LOG_PRETTY: z.enum(['true', 'false']).default('false'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  OTEL_SERVICE_NAME: z.string().min(1).default('3dmini-api'),
  /** dev = local only, no auth on /v1/admin; cloudflare-access = verify the Access JWT. */
  ADMIN_AUTH_MODE: z.enum(['dev', 'cloudflare-access']).default('dev'),
  CF_ACCESS_TEAM_DOMAIN: z
    .string()
    .regex(/^[a-z0-9-]+\.cloudflareaccess\.com$/, 'must be <team>.cloudflareaccess.com')
    .optional(),
  CF_ACCESS_AUD: z
    .string()
    .regex(/^[a-f0-9]{64}$/, 'must be the 64-hex Access AUD tag')
    .optional(),
  /** Staff identity used in dev mode (local mocks; matches the seeded staff user). */
  ADMIN_DEV_EMAIL: z.string().min(3).max(254).default('seed@admin'),
  ...storageEnvShape,
  /** Secure cookies (__Host- prefix). false only for plain-http local development. */
  COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
  /** HMAC secret for the local payment simulator and claim codes (openssl rand -hex 32). */
  APP_SECRET: z.string().min(16).default('local-dev-secret-change-me'),
  /** Cloudflare Turnstile secret; empty = verification skipped (local only). */
  TURNSTILE_SECRET_KEY: z.string().min(10).optional(),
  /** Public storefront URL used in links (emails, payment return). */
  APP_URL: httpUrlSchema.default('http://localhost:3000'),
  /** Stripe (test or live). Empty = local payment simulator (ADR-0008, ADR-0026). */
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^sk_(test|live)_[A-Za-z0-9_]+$/, 'must be a Stripe secret key')
    .optional(),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_[A-Za-z0-9_]+$/, 'must start with whsec_')
    .optional(),
  /** WebAuthn relying party id = registrable domain of APP_URL (localhost locally). */
  WEBAUTHN_RP_ID: z.string().min(1).optional(),
  /** Max upload size for 3D models and images. */
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1_000_000).max(200_000_000).default(25_000_000),
};

export function loadEnv(source: Record<string, string | undefined> = process.env) {
  return createServerEnv(shape, {
    source,
    refine: (env, ctx) => {
      refineStorageEnv(env, ctx);
      requireInProduction(env, ctx, [
        'TURNSTILE_SECRET_KEY',
        'STRIPE_SECRET_KEY',
        'WEBAUTHN_RP_ID',
        'OTEL_EXPORTER_OTLP_ENDPOINT',
      ]);
      const prod = env.APP_ENV === 'production';
      if (prod && env.ADMIN_AUTH_MODE !== 'cloudflare-access') {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_AUTH_MODE'],
          message: 'must be cloudflare-access in production',
        });
      }
      if (prod && (env.COOKIE_SECURE !== 'true' || env.APP_SECRET.startsWith('local-dev'))) {
        ctx.addIssue({
          code: 'custom',
          path: ['APP_SECRET'],
          message: 'production needs COOKIE_SECURE=true and a real APP_SECRET',
        });
      }
      if (prod && env.APP_SECRET.length < 32) {
        ctx.addIssue({ code: 'custom', path: ['APP_SECRET'], message: 'at least 32 characters' });
      }
      if (prod && !env.APP_URL.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must be https in production' });
      }
      if (env.STRIPE_SECRET_KEY && !env.STRIPE_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['STRIPE_WEBHOOK_SECRET'],
          message: 'required when STRIPE_SECRET_KEY is set',
        });
      }
      if (prod && env.STRIPE_SECRET_KEY?.startsWith('sk_test')) {
        ctx.addIssue({
          code: 'custom',
          path: ['STRIPE_SECRET_KEY'],
          message: 'production needs a live Stripe key',
        });
      }
      if (
        env.ADMIN_AUTH_MODE === 'cloudflare-access' &&
        (!env.CF_ACCESS_TEAM_DOMAIN || !env.CF_ACCESS_AUD)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['CF_ACCESS_AUD'],
          message: 'CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are required',
        });
      }
    },
  });
}

export type ApiEnv = ReturnType<typeof loadEnv>;

export const API_ENV = Symbol('API_ENV');
