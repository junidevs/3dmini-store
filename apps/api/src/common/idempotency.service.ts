import { type DbHandle, idempotencyKeys } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { DB } from '../database/database.module.js';
import { sha256 } from './http.js';
import { ProblemException } from './problem.js';

/**
 * Idempotency-Key for payment/order/refund/claim mutations (MASTER_PROMPT): the key + scope
 * + request hash is stored; a replay returns the stored response, a different payload -> 422,
 * a request still in flight -> 409.
 */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  keyFrom(req: FastifyRequest): string {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(key)) {
      throw ProblemException.validation([
        { path: 'Idempotency-Key', message: 'header required (16-64 url-safe characters)' },
      ]);
    }
    return key;
  }

  async run<T>(
    scope: string,
    key: string,
    payload: unknown,
    fn: () => Promise<{ status: number; body: T }>,
  ): Promise<{ status: number; body: T }> {
    const requestHash = sha256(JSON.stringify(payload));
    const inserted = await this.handle.db
      .insert(idempotencyKeys)
      .values({
        scope,
        key,
        requestHash,
        state: 'in_flight',
        expiresAt: sql`now() + interval '24 hours'`,
      })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length === 0) {
      const [row] = await this.handle.db
        .select()
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)))
        .limit(1);
      if (!row) throw ProblemException.conflict('Idempotency key race - retry');
      if (row.requestHash !== requestHash)
        throw ProblemException.unprocessable('Idempotency-Key reused with a different request');
      if (row.state === 'in_flight')
        throw ProblemException.conflict('Request with this Idempotency-Key is still in progress');
      return { status: row.statusCode ?? 200, body: row.response as T };
    }
    try {
      const result = await fn();
      await this.handle.db
        .update(idempotencyKeys)
        .set({ state: 'done', statusCode: result.status, response: result.body })
        .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
      return result;
    } catch (error) {
      // Failed requests may be retried with the same key.
      await this.handle.db
        .delete(idempotencyKeys)
        .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
      throw error;
    }
  }
}
