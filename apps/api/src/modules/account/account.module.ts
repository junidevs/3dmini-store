import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../settings/platform.module.js';
import { OrdersModule } from '../shop/orders.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';

/** Customer account: profile, addresses, wishlist, stock alerts, GDPR export and deletion. */
@Module({
  imports: [PlatformModule, IdentityModule, OrdersModule],
  providers: [AccountService],
  controllers: [AccountController],
})
export class AccountModule {}
