import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loggerOptions } from '@3dmini/observability';
import { API_ENV, type ApiEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { AdminCatalogController } from './modules/admin/admin-catalog.controller.js';
import { AdminCatalogService } from './modules/admin/admin-catalog.service.js';
import { AdminMediaController } from './modules/admin/admin-media.controller.js';
import { AdminMediaService } from './modules/admin/admin-media.service.js';
import { AdminPlatformController } from './modules/admin/admin-platform.controller.js';
import { AdminPlatformService } from './modules/admin/admin-platform.service.js';
import { AdminController } from './modules/admin/admin.controller.js';
import { AdminOpsController } from './modules/admin/admin-ops.controller.js';
import { AdminOpsService } from './modules/admin/admin-ops.service.js';
import { AuditService } from './modules/audit/audit.service.js';
import { IdempotencyService } from './common/idempotency.service.js';
import { AuthService } from './modules/identity/auth.service.js';
import { SearchController } from './modules/search/search.controller.js';
import { ShopController } from './modules/shop/shop.controller.js';
import { ShopService } from './modules/shop/shop.service.js';
import { SupportService } from './modules/support/support.service.js';
import { MediaController } from './modules/storage/media.controller.js';
import { StorageService } from './modules/storage/storage.service.js';
import { AdminGuard } from './modules/admin/admin.guard.js';
import { CatalogController } from './modules/catalog/catalog.controller.js';
import { CatalogRepository } from './modules/catalog/catalog.repository.js';
import { HealthController } from './modules/health/health.controller.js';
import { MarketsController } from './modules/markets/markets.controller.js';
import { MarketsService } from './modules/markets/markets.service.js';
import { PagesController } from './modules/pages/pages.controller.js';
import { SettingsController } from './modules/settings/settings.controller.js';
import { SettingsService } from './modules/settings/settings.service.js';
import { AccountController } from './modules/account/account.controller.js';
import { AccountService } from './modules/account/account.service.js';
import { PasskeysService } from './modules/identity/passkeys.service.js';
import { PaymentsService } from './modules/payments/payments.service.js';
import { WebhooksController } from './modules/payments/webhooks.controller.js';
import { AdminLaunchController } from './modules/admin/admin-launch.controller.js';
import { AdminLaunchService } from './modules/admin/admin-launch.service.js';
import { AdminReviewsController } from './modules/admin/admin-reviews.controller.js';
import { ReviewsController } from './modules/reviews/reviews.controller.js';
import { ReviewsService } from './modules/reviews/reviews.service.js';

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
        AuditService,
        StorageService,
        AdminCatalogService,
        AdminMediaService,
        AdminPlatformService,
        IdempotencyService,
        ShopService,
        AuthService,
        SupportService,
        AdminOpsService,
        AccountService,
        PasskeysService,
        PaymentsService,
        AdminLaunchService,
        ReviewsService,
      ],
      exports: [API_ENV],
      controllers: [
        HealthController,
        SettingsController,
        MarketsController,
        CatalogController,
        PagesController,
        AdminController,
        AdminCatalogController,
        AdminMediaController,
        AdminPlatformController,
        MediaController,
        ShopController,
        SearchController,
        AdminOpsController,
        AccountController,
        WebhooksController,
        AdminLaunchController,
        ReviewsController,
        AdminReviewsController,
      ],
    };
  }
}
