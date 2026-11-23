import { ProblemException } from './problem.js';

/** Maps PostgreSQL constraint errors (also when wrapped by Drizzle) to RFC 9457 problems. */
export function pgErrorCode(error: unknown): string | undefined {
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === 'string') return direct;
  const cause = (error as { cause?: { code?: unknown } }).cause?.code;
  return typeof cause === 'string' ? cause : undefined;
}

export function rethrowDbError(error: unknown, what: string): never {
  const code = pgErrorCode(error);
  if (code === '23505')
    throw ProblemException.conflict(`${what} already exists (unique value taken)`);
  if (code === '23503') throw ProblemException.conflict(`${what} is referenced by other records`);
  if (code === '23514') throw ProblemException.unprocessable(`${what} violates a business rule`);
  throw error;
}
