import { writeFile } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { BossService } from './boss.service.js';
import { LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';

/** Cron schedules (pg-boss) and the liveness file used by the Docker healthcheck. */
@Injectable()
export class SchedulesService {
  constructor(
    @Inject(BossService) private readonly bossService: BossService,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  async start(): Promise<void> {
    const boss = this.bossService.boss;
    await boss.schedule('system.heartbeat', '* * * * *', null, { tz: 'Europe/Warsaw' });
    await boss.work('system.heartbeat', async () => {
      this.log.info('heartbeat');
      await this.touch();
    });
    await this.touch();
  }

  async touch(): Promise<void> {
    await writeFile(this.env.HEARTBEAT_FILE, new Date().toISOString()).catch(() => undefined);
  }
}
