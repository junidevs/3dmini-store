import {
  EVENT_TYPES,
  type EventEnvelope,
  type EventType,
  eventPayloads,
  eventQueueName,
} from '@3dmini/contracts';
import { type DbHandle, inboxEvents } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { BossService } from './boss.service.js';
import { DB, LOGGER } from './env.js';

type Tx = Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0];
export type Subscriber = (event: EventEnvelope, tx: Tx) => Promise<void>;

/**
 * Event consumers. Every subscriber runs in a transaction that first inserts
 * (consumer, event_id) into inbox_events; a duplicate delivery hits the primary key and is
 * skipped, so every consumer is idempotent (ADR-0011). Slices register real subscribers
 * (search index, cache revalidation, emails) here.
 */
@Injectable()
export class ConsumersService {
  private readonly subscribers = new Map<EventType, { name: string; handler: Subscriber }[]>();

  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(BossService) private readonly bossService: BossService,
    @Inject(LOGGER) private readonly log: Logger,
  ) {
    for (const type of EVENT_TYPES) {
      this.subscribe(type, 'event-log', (event) => {
        this.log.info({ eventId: event.id, type: event.type }, 'domain event consumed');
        return Promise.resolve();
      });
    }
  }

  subscribe(type: EventType, name: string, handler: Subscriber): void {
    const list = this.subscribers.get(type) ?? [];
    list.push({ name, handler });
    this.subscribers.set(type, list);
  }

  async start(): Promise<void> {
    for (const type of EVENT_TYPES) {
      await this.bossService.boss.work<EventEnvelope>(eventQueueName(type), async (jobs) => {
        for (const job of jobs) await this.dispatch(type, job.data);
      });
    }
  }

  async dispatch(type: EventType, event: EventEnvelope): Promise<void> {
    const payload = eventPayloads[type].safeParse(event.payload);
    if (!payload.success) {
      this.log.error({ eventId: event.id, type }, 'invalid event payload - skipped');
      return;
    }
    for (const { name, handler } of this.subscribers.get(type) ?? []) {
      await this.handle.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(inboxEvents)
          .values({ consumer: name, eventId: event.id })
          .onConflictDoNothing()
          .returning();
        if (inserted.length === 0) return; // already processed
        await handler(event, tx);
      });
    }
  }
}
