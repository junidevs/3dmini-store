import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

export const PLACEHOLDER_VALUE = '[XXXXX]';

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment:\n - ${issues.join('\n - ')}`);
    this.name = 'EnvValidationError';
  }
}

type Source = Record<string, string | undefined>;

function placeholderIssues(keys: string[], source: Source): string[] {
  if (source.APP_ENV !== 'production') return [];
  return keys
    .filter((key) => source[key]?.includes(PLACEHOLDER_VALUE))
    .map((key) => `${key} is still ${PLACEHOLDER_VALUE}`);
}

/** Throws when APP_ENV=production and any listed variable still holds [XXXXX]. */
export function assertNoPlaceholders(keys: string[], source: Source = process.env): void {
  const issues = placeholderIssues(keys, source);
  if (issues.length > 0) throw new EnvValidationError(issues);
}

/** Formats Standard Schema issues as "PATH: message" (never the value). */
export function formatEnvIssues(
  issues: readonly { message: string; path?: readonly (PropertyKey | { key: PropertyKey })[] }[],
): string[] {
  return issues.map((issue) => {
    const path = (issue.path ?? [])
      .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
      .join('.');
    return `${path || 'env'}: ${issue.message}`;
  });
}

/**
 * Validates process env at boot (MASTER_PROMPT <docs_env_and_git>, ADR-0031). With
 * APP_ENV=production any value still equal to [XXXXX] is refused, so a half-configured deploy
 * never starts. Error messages name the variable but never echo its value.
 */
export function parseEnv<S extends z.ZodObject>(
  schema: S,
  source: Source = process.env,
): z.infer<S> {
  const issues = placeholderIssues(Object.keys(schema.shape), source);
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    for (const issue of parsed.error.issues)
      issues.push(`${issue.path.join('.')}: ${issue.message}`);
  }
  if (issues.length > 0 || !parsed.success) throw new EnvValidationError(issues);
  return parsed.data;
}

type Shape = Record<string, z.ZodType>;
type Refine<T extends Shape> = (env: z.output<z.ZodObject<T>>, ctx: z.RefinementCtx) => void;

/**
 * Server env built on `@t3-oss/env-core` (empty strings count as unset, typed result, one
 * schema per app) plus our production rules: placeholder refusal and cross-field `refine`.
 * The result is frozen so nothing mutates configuration at runtime.
 */
export function createServerEnv<T extends Shape>(
  server: T,
  options: { source?: Source; refine?: Refine<T> } = {},
): Readonly<z.output<z.ZodObject<T>>> {
  const source = options.source ?? process.env;
  const early = placeholderIssues(Object.keys(server), source);
  if (early.length > 0) throw new EnvValidationError(early);
  const env = createEnv({
    server,
    runtimeEnv: source,
    isServer: true,
    emptyStringAsUndefined: true,
    createFinalSchema: (shape) => {
      const object = z.object(shape as T);
      return options.refine ? object.superRefine(options.refine) : object;
    },
    onValidationError: (issues) => {
      throw new EnvValidationError(formatEnvIssues(issues));
    },
  });
  return Object.freeze({ ...env }) as Readonly<z.output<z.ZodObject<T>>>;
}

/** Adds an issue for every listed key that is unset when APP_ENV=production. */
export function requireInProduction(
  env: { APP_ENV: string } & Record<string, unknown>,
  ctx: z.RefinementCtx,
  keys: string[],
): void {
  if (env.APP_ENV !== 'production') return;
  for (const key of keys) {
    if (env[key] === undefined || env[key] === '')
      ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' });
  }
}

export const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

export const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
/** Deployment environment; only 'production' enables strict checks (NODE_ENV is about the build). */
export const appEnvSchema = z.enum(['local', 'ci', 'production']).default('local');
export const logLevelSchema = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
  .default('info');
export const databaseUrlSchema = z
  .string()
  .regex(/^postgres(ql)?:\/\/[^\s]+$/, 'must be a postgres:// URL');
/** http(s) URL without trailing slash (links are built by concatenation). */
export const httpUrlSchema = z
  .url({ protocol: /^https?$/ })
  .transform((v) => v.replace(/\/+$/, ''));

/** StoragePort selection (ADR-0031), shared by api, worker and the migrate job. */
export const storageEnvShape = {
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_DIR: z.string().min(1).default('./.data/media'),
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, 'must be a valid bucket name')
    .optional(),
  S3_REGION: z.string().min(1).default('auto'),
  S3_ACCESS_KEY_ID: z.string().min(16).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(32).optional(),
};

export function refineStorageEnv(
  env: { APP_ENV: string; STORAGE_DRIVER: 'local' | 's3' } & Record<string, unknown>,
  ctx: z.RefinementCtx,
): void {
  if (env.APP_ENV === 'production' && env.STORAGE_DRIVER !== 's3') {
    ctx.addIssue({
      code: 'custom',
      path: ['STORAGE_DRIVER'],
      message: 'must be s3 in production (media on a local volume has no backup, ADR-0031)',
    });
  }
  if (env.STORAGE_DRIVER === 's3') {
    for (const key of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
      if (!env[key])
        ctx.addIssue({ code: 'custom', path: [key], message: 'required when STORAGE_DRIVER=s3' });
    }
  }
}
