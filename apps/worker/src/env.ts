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

/** Worker env (ADR-0031): validated once at boot with @t3-oss/env-core. */
const shape = {
  NODE_ENV: nodeEnvSchema,
  APP_ENV: appEnvSchema,
  DATABASE_URL: databaseUrlSchema,
  LOG_LEVEL: logLevelSchema,
  LOG_PRETTY: z.enum(['true', 'false']).default('false'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  OTEL_SERVICE_NAME: z.string().min(1).default('3dmini-worker'),
  ...storageEnvShape,
  /** 3D optimisation runs in a worker thread with this heap cap (ADR-0031). */
  ASSET_WORKER_MAX_MB: z.coerce.number().int().min(256).max(8192).default(2048),
  ASSET_WORKER_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(900_000).default(300_000),
  OUTBOX_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(10),
  HEARTBEAT_FILE: z.string().default('/tmp/worker-alive'),
  /** EmailPort SMTP (Mailpit locally: smtp://mailpit:1025; production: Brevo SMTP relay). */
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).default('smtp://localhost:51025'),
  MAIL_FROM: z.string().default('3dmini-store <sklep@3dmini.local>'),
  APP_URL: httpUrlSchema.default('http://localhost:3000'),
  ADMIN_URL: httpUrlSchema.default('http://localhost:3001'),
  /** Stripe refunds (PaymentPort). Empty = simulator, refunds are recorded only. */
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^sk_(test|live)_[A-Za-z0-9_]+$/, 'must be a Stripe secret key')
    .optional(),
  /** InvoicingPort: Fakturownia account subdomain + API token. Empty = FakeInvoicingAdapter. */
  FAKTUROWNIA_DOMAIN: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  FAKTUROWNIA_API_TOKEN: z.string().optional(),
  /** IndexNow key; pings only when APP_ENV=production. */
  INDEXNOW_KEY: z.string().optional(),
  /** Max stock-alert e-mails per 5-minute run (email quota guard, ADR-0018). */
  STOCK_ALERT_BATCH: z.coerce.number().int().min(1).max(1000).default(100),
};

export function loadEnv(source: Record<string, string | undefined> = process.env) {
  return createServerEnv(shape, {
    source,
    refine: (env, ctx) => {
      refineStorageEnv(env, ctx);
      requireInProduction(env, ctx, [
        'STRIPE_SECRET_KEY',
        'FAKTUROWNIA_DOMAIN',
        'FAKTUROWNIA_API_TOKEN',
        'OTEL_EXPORTER_OTLP_ENDPOINT',
      ]);
      if (env.APP_ENV === 'production') {
        if (!env.APP_URL.startsWith('https://') || !env.ADMIN_URL.startsWith('https://'))
          ctx.addIssue({
            code: 'custom',
            path: ['APP_URL'],
            message: 'must be https in production',
          });
        if (env.SMTP_URL.includes('localhost') || env.SMTP_URL.includes('mailpit'))
          ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'real SMTP relay required' });
        if (env.STRIPE_SECRET_KEY?.startsWith('sk_test'))
          ctx.addIssue({
            code: 'custom',
            path: ['STRIPE_SECRET_KEY'],
            message: 'live key required',
          });
      }
      if (Boolean(env.FAKTUROWNIA_DOMAIN) !== Boolean(env.FAKTUROWNIA_API_TOKEN))
        ctx.addIssue({
          code: 'custom',
          path: ['FAKTUROWNIA_API_TOKEN'],
          message: 'FAKTUROWNIA_DOMAIN and FAKTUROWNIA_API_TOKEN go together',
        });
    },
  });
}

export type WorkerEnv = ReturnType<typeof loadEnv>;
export const WORKER_ENV = Symbol('WORKER_ENV');
export const LOGGER = Symbol('LOGGER');
export const DB = Symbol('DB');
