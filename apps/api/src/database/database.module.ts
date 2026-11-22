import { type DbHandle, createDb } from '@3dmini/db';
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { API_ENV, type ApiEnv } from '../config/env.js';

export const DB = Symbol('DB');

@Global()
@Module({
  providers: [
    {
      provide: DB,
      inject: [API_ENV],
      useFactory: (env: ApiEnv): DbHandle =>
        createDb(env.DATABASE_URL, { applicationName: '3dmini-api', max: 10 }),
    },
  ],
  exports: [DB],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  async onApplicationShutdown(): Promise<void> {
    await this.handle.close();
  }
}
