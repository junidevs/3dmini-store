import { z } from 'zod';

export const PLACEHOLDER_VALUE = '[XXXXX]';

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment:\n - ${issues.join('\n - ')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates process env at boot (MASTER_PROMPT <docs_env_and_git>). With APP_ENV=production any value
 * still equal to [XXXXX] is refused, so a half-configured deploy never starts.
 * Error messages name the variable but never echo its value.
 */
export function parseEnv<S extends z.ZodObject>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const isProduction = source.APP_ENV === 'production';
  const issues: string[] = [];
  if (isProduction) {
    for (const key of Object.keys(schema.shape)) {
      if (source[key]?.includes(PLACEHOLDER_VALUE))
        issues.push(`${key} is still ${PLACEHOLDER_VALUE}`);
    }
  }
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    for (const issue of parsed.error.issues)
      issues.push(`${issue.path.join('.')}: ${issue.message}`);
  }
  if (issues.length > 0 || !parsed.success) throw new EnvValidationError(issues);
  return parsed.data;
}

export const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

export const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
/** Deployment environment; only 'production' enables strict checks (NODE_ENV is about the build). */
export const appEnvSchema = z.enum(['local', 'ci', 'production']).default('local');
