import { appEnvSchema, nodeEnvSchema, parseEnv } from '@3dmini/contracts';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    APP_ENV: appEnvSchema,
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().default('0.0.0.0'),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    LOG_PRETTY: z.enum(['true', 'false']).default('false'),
    /** dev = local only, no auth on /v1/admin; cloudflare-access = verify the Access JWT. */
    ADMIN_AUTH_MODE: z.enum(['dev', 'cloudflare-access']).default('dev'),
    CF_ACCESS_TEAM_DOMAIN: z.string().optional(),
    CF_ACCESS_AUD: z.string().optional(),
    /** Staff identity used in dev mode (local mocks; matches the seeded staff user). */
    ADMIN_DEV_EMAIL: z.string().min(3).max(254).default('seed@admin'),
    /** Local file storage for uploads (StoragePort local adapter; R2 adapter in production). */
    MEDIA_DIR: z.string().default('./.data/media'),
    /** Max upload size for 3D models and images. */
    UPLOAD_MAX_BYTES: z.coerce.number().int().min(1_000_000).max(100_000_000).default(25_000_000),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === 'production' && env.ADMIN_AUTH_MODE !== 'cloudflare-access') {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_AUTH_MODE'],
        message: 'must be cloudflare-access in production',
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
  });

export type ApiEnv = z.infer<typeof schema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  return parseEnv(schema, source);
}

export const API_ENV = Symbol('API_ENV');
