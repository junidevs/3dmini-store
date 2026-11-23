import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Logger } from 'pino';
import { BossService } from './boss.service.js';
import { ConsumersService } from './consumers.service.js';
import { LOGGER, type WorkerEnv } from './env.js';
import { OutboxRelayService } from './outbox-relay.service.js';
import { LaunchService } from './launch.service.js';
import { SchedulesService } from './schedules.service.js';
import { WorkerModule } from './worker.module.js';

export async function startWorker(
  env: WorkerEnv,
  options: { relayLoop?: boolean } = {},
): Promise<INestApplicationContext> {
  const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  app.enableShutdownHooks();
  await app.get(BossService).start();
  await app.get(ConsumersService).start();
  const schedules = app.get(SchedulesService);
  await schedules.start();
  await app.get(LaunchService).start();
  if (options.relayLoop !== false) {
    app.get(OutboxRelayService).start(() => void schedules.touch());
  }
  app.get<Logger>(LOGGER).info('worker started');
  return app;
}
