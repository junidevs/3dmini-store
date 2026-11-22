import { EVENT_TYPES, eventQueueName } from '@3dmini/contracts';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import { LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';

export const SYSTEM_QUEUES = ['system.heartbeat'] as const;

/** Owns the pg-boss instance (ADR-0006). Queues are created idempotently at start. */
@Injectable()
export class BossService implements OnApplicationShutdown {
  readonly boss: PgBoss;
  private started = false;

  constructor(
    @Inject(WORKER_ENV) env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {
    this.boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      schema: 'pgboss',
      application_name: '3dmini-worker',
    });
    this.boss.on('error', (error) => {
      this.log.error({ err: error }, 'pg-boss error');
    });
  }

  async start(): Promise<void> {
    await this.boss.start();
    this.started = true;
    for (const name of [...SYSTEM_QUEUES, ...EVENT_TYPES.map(eventQueueName)]) {
      await this.boss.createQueue(name);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.started) await this.boss.stop({ graceful: true });
  }
}
