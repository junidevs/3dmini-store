import { type EventPayload, type EventType, eventPayloads } from '@3dmini/contracts';
import type { Database } from './client.js';
import { outboxEvents } from './schema/system.js';

/** Any Drizzle executor: the database or a transaction. */
export type Executor = Pick<Database, 'insert' | 'select' | 'update' | 'delete' | 'execute'>;

/**
 * Publishes a domain event through the transactional outbox (ADR-0011). Call it with the
 * transaction of the business change, so the event exists exactly when the change commits.
 * The payload is validated against the contracts schema before it is stored.
 */
export async function publishEvent<T extends EventType>(
  tx: Executor,
  type: T,
  aggregateId: string,
  payload: EventPayload<T>,
): Promise<void> {
  const parsed = eventPayloads[type].parse(payload) as object;
  await tx.insert(outboxEvents).values({ type, aggregateId, payload: parsed });
}
