import { loggerOptions } from '@3dmini/observability';
import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { API_ENV, type ApiEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { AccountModule } from './modules/account/account.module.js';
import { BackOfficeModule } from './modules/admin/back-office.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CoreModule } from './modules/core/core.module.js';
import { HealthController } from './modules/health/health.controller.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { PlatformModule } from './modules/settings/platform.module.js';
import { OrdersModule } from './modules/shop/orders.module.js';
import { SupportModule } from './modules/support/support.module.js';

/**
 * Modular monolith root (ADR-0031): one Nest module per bounded context; a module sees only
 * what the modules it imports export. Table ownership is enforced separately by
 * scripts/check-boundaries.mjs (docs/architecture/modules.md).
 */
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
        CoreModule,
        PlatformModule,
        IdentityModule,
        SupportModule,
        CatalogModule,
        OrdersModule,
        AccountModule,
        ReviewsModule,
        BackOfficeModule,
      ],
      providers: [{ provide: API_ENV, useValue: env }],
      exports: [API_ENV],
      controllers: [HealthController],
    };
  }
}
