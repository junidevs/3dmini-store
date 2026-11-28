import { Module } from '@nestjs/common';
import { PlatformModule } from '../settings/platform.module.js';
import { OrdersModule } from '../shop/orders.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { AdminLaunchController } from './admin-launch.controller.js';
import { AdminLaunchService } from './admin-launch.service.js';
import { AdminMediaController } from './admin-media.controller.js';
import { AdminMediaService } from './admin-media.service.js';
import { AdminOpsController } from './admin-ops.controller.js';
import { AdminOpsService } from './admin-ops.service.js';
import { AdminPlatformController } from './admin-platform.controller.js';
import { AdminPlatformService } from './admin-platform.service.js';
import { AdminController } from './admin.controller.js';

/**
 * Back office (/v1/admin behind Cloudflare Access + AdminGuard). Its writes into other
 * contexts are frozen in docs/architecture/boundary-baseline.json and move into the owning
 * modules over time (docs/architecture/modules.md).
 */
@Module({
  imports: [PlatformModule, OrdersModule],
  providers: [
    AdminCatalogService,
    AdminMediaService,
    AdminPlatformService,
    AdminOpsService,
    AdminLaunchService,
  ],
  controllers: [
    AdminController,
    AdminCatalogController,
    AdminMediaController,
    AdminPlatformController,
    AdminOpsController,
    AdminLaunchController,
  ],
})
export class BackOfficeModule {}
