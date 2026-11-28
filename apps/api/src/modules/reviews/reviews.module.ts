import { Module } from '@nestjs/common';
import { AdminReviewsController } from '../admin/admin-reviews.controller.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

/** Verified-purchase reviews and their moderation (ADR-0030). */
@Module({
  imports: [CatalogModule, IdentityModule],
  providers: [ReviewsService],
  controllers: [ReviewsController, AdminReviewsController],
})
export class ReviewsModule {}
