import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loggerOptions } from '@3dmini/observability';
import { API_ENV, type ApiEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { AdminController } from './modules/admin/admin.controller.js';
import { AdminGuard } from './modules/admin/admin.guard.js';
import { CatalogController } from './modules/catalog/catalog.controller.js';
import { CatalogRepository } from './modules/catalog/catalog.repository.js';
import { HealthController } from './modules/health/health.controller.js';
import { MarketsController } from './modules/markets/markets.controller.js';
import { MarketsService } from './modules/markets/markets.service.js';
import { PagesController } from './modules/pages/pages.controller.js';
import { SettingsController } from './modules/settings/settings.controller.js';
import { SettingsService } from './modules/settings/settings.service.js';

@Module({})
export class AppModule {
  static forRoot(env: ApiEnv): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            ...loggerOptions({
              service: 'api',
              level: env.LOG_LEVEL,
              pretty: env.LOG_PRETTY === 'true',
            }),
            autoLogging: { ignore: (req) => req.url?.startsWith('/v1/health') ?? false },
          },
        }),
        DatabaseModule,
      ],
      providers: [
        { provide: API_ENV, useValue: env },
        SettingsService,
        MarketsService,
        CatalogRepository,
        AdminGuard,
      ],
      exports: [API_ENV],
      controllers: [
        HealthController,
        SettingsController,
        MarketsController,
        CatalogController,
        PagesController,
        AdminController,
      ],
    };
  }
}
