import { appEnvSchema, nodeEnvSchema, parseEnv } from '@3dmini/contracts';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_ENV: appEnvSchema,
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_PRETTY: z.enum(['true', 'false']).default('false'),
  OUTBOX_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(10),
  HEARTBEAT_FILE: z.string().default('/tmp/worker-alive'),
  /** EmailPort SMTP (Mailpit locally: smtp://mailpit:1025; production: Brevo SMTP relay). */
  SMTP_URL: z.string().default('smtp://localhost:51025'),
  MAIL_FROM: z.string().default('3dmini-store <sklep@3dmini.local>'),
  APP_URL: z.string().default('http://localhost:3000'),
  ADMIN_URL: z.string().default('http://localhost:3001'),
  /** Stripe refunds (PaymentPort). Empty = simulator, refunds are recorded only. */
  STRIPE_SECRET_KEY: z.string().optional(),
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
});

export type WorkerEnv = z.infer<typeof schema>;
export const loadEnv = (source: Record<string, string | undefined> = process.env): WorkerEnv =>
  parseEnv(schema, source);
export const WORKER_ENV = Symbol('WORKER_ENV');
export const LOGGER = Symbol('LOGGER');
export const DB = Symbol('DB');
