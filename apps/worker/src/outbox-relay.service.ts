import { type EventEnvelope, eventQueueName, isEventType } from '@3dmini/contracts';
import { type DbHandle, outboxEvents } from '@3dmini/db';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { fromDrizzle } from 'pg-boss';
import type { Logger } from 'pino';
import { BossService } from './boss.service.js';
import { DB, LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';

interface OutboxRow extends Record<string, unknown> {
  id: string;
  type: string;
  version: number;
  aggregate_id: string;
  payload: unknown;
  occurred_at: Date | string;
  attempts: number;
}

/**
 * Transactional outbox relay (ADR-0011): claims due rows with FOR UPDATE SKIP LOCKED and enqueues
 * one pg-boss job per event in the SAME transaction (pg-boss fromDrizzle adapter), then marks the
 * row published. Either both happen or neither does, so the relay never loses an event.
 * Consumers are still idempotent (inbox_events) because a job can be retried.
 */
@Injectable()
export class OutboxRelayService implements OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(BossService) private readonly bossService: BossService,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  start(onTick?: () => void): void {
    const loop = async (): Promise<void> => {
      if (this.stopped) return;
      try {
        await this.relayOnce();
        onTick?.();
      } catch (error) {
        this.log.error({ err: error }, 'outbox relay iteration failed');
      }
      this.scheduleNext(() => void loop());
    };
    void loop();
  }

  private scheduleNext(fn: () => void): void {
    if (this.stopped) return;
    this.timer = setTimeout(fn, this.env.OUTBOX_POLL_MS);
  }

  /** Returns the number of events published in this iteration. */
  async relayOnce(): Promise<number> {
    return this.handle.db.transaction(async (tx) => {
      const claimed = await tx.execute<OutboxRow>(sql`
        SELECT id, type, version, aggregate_id, payload, occurred_at, attempts
        FROM outbox_events
        WHERE status = 'pending' AND next_attempt_at <= now()
        ORDER BY occurred_at
        LIMIT ${this.env.OUTBOX_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED`);
      let published = 0;
      for (const row of claimed.rows) {
        if (!isEventType(row.type)) {
          await tx
            .update(outboxEvents)
            .set({ status: 'dead', lastError: `unknown event type ${row.type}` })
            .where(eq(outboxEvents.id, row.id));
          this.log.error({ eventId: row.id, type: row.type }, 'unknown outbox event type - dead');
          continue;
        }
        const envelope: EventEnvelope = {
          id: row.id,
          type: row.type,
          version: row.version,
          aggregateId: row.aggregate_id,
          occurredAt: new Date(row.occurred_at).toISOString(),
          payload: row.payload,
        };
        await tx.execute(sql`SAVEPOINT relay_event`);
        try {
          await this.bossService.boss.send(eventQueueName(row.type), envelope, {
            db: fromDrizzle(tx, sql),
            singletonKey: row.id,
          });
          await tx
            .update(outboxEvents)
            .set({ status: 'published', publishedAt: new Date() })
            .where(eq(outboxEvents.id, row.id));
          await tx.execute(sql`RELEASE SAVEPOINT relay_event`);
          published += 1;
        } catch (error) {
          await tx.execute(sql`ROLLBACK TO SAVEPOINT relay_event`);
          const attempts = row.attempts + 1;
          const dead = attempts >= this.env.OUTBOX_MAX_ATTEMPTS;
          const backoffSeconds = Math.min(3600, 2 ** attempts);
          await tx
            .update(outboxEvents)
            .set({
              attempts,
              status: dead ? 'dead' : 'pending',
              lastError: String(error).slice(0, 1000),
              nextAttemptAt: sql`now() + make_interval(secs => ${backoffSeconds})`,
            })
            .where(eq(outboxEvents.id, row.id));
          if (dead) this.log.error({ eventId: row.id, attempts }, 'outbox event dead-lettered');
          else this.log.warn({ eventId: row.id, attempts }, 'outbox event retry scheduled');
        }
      }
      return published;
    });
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
