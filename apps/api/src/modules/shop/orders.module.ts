import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import { WebhooksController } from '../payments/webhooks.controller.js';
import { PlatformModule } from '../settings/platform.module.js';
import { SupportModule } from '../support/support.module.js';
import { ShopController } from './shop.controller.js';
import { ShopService } from './shop.service.js';

/** Orders and payments: cart, checkout, order lifecycle, PaymentPort and webhooks. */
@Module({
  imports: [PlatformModule, IdentityModule, SupportModule],
  providers: [ShopService, PaymentsService],
  controllers: [ShopController, WebhooksController],
  exports: [ShopService, PaymentsService],
})
export class OrdersModule {}
