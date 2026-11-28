import { type DbHandle, createDb } from '@3dmini/db';
import { loggerOptions } from '@3dmini/observability';
import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { pino } from 'pino';
import { AssetsService } from './assets/assets.service.js';
import { BossService } from './boss.service.js';
import { ConsumersService } from './consumers.service.js';
import { DB, LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';
import { OutboxRelayService } from './outbox-relay.service.js';
import { NotificationsService } from './notifications.service.js';
import { SchedulesService } from './schedules.service.js';
import { LaunchService } from './launch.service.js';

@Module({})
export class WorkerModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  static forRoot(env: WorkerEnv): DynamicModule {
    return {
      module: WorkerModule,
      providers: [
        { provide: WORKER_ENV, useValue: env },
        {
          provide: LOGGER,
          useValue: pino(
            loggerOptions({
              service: 'worker',
              level: env.LOG_LEVEL,
              pretty: env.LOG_PRETTY === 'true',
            }),
          ),
        },
        {
          provide: DB,
          useFactory: () =>
            createDb(env.DATABASE_URL, { applicationName: '3dmini-worker', max: 10 }),
        },
        BossService,
        OutboxRelayService,
        ConsumersService,
        SchedulesService,
        NotificationsService,
        LaunchService,
        AssetsService,
      ],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.handle.close();
  }
}
