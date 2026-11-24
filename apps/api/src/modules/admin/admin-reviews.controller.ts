import {
  type AdminReviewModeration,
  REVIEW_STATUSES,
  adminReviewModerationSchema,
} from '@3dmini/contracts';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ReviewsService } from '../reviews/reviews.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const listQuery = z
  .object({
    status: z.enum([...REVIEW_STATUSES, 'all']).default('pending'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

/** Review moderation queue: publish or reject, optional public reply (ADR-0030). */
@Controller('admin/reviews')
@UseGuards(AdminGuard)
@Roles(['support', 'content'])
export class AdminReviewsController {
  constructor(@Inject(ReviewsService) private readonly reviews: ReviewsService) {}

  @Get()
  @Header('cache-control', 'no-store')
  list(@Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {
    return this.reviews.adminList(q.status, q.limit, q.offset);
  }

  @Post(':id/moderate')
  @HttpCode(200)
  async moderate(
    @Req() req: AdminRequest,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: adminReviewModerationSchema }) body: AdminReviewModeration,
  ) {
    await this.reviews.moderate(id, body, staffOf(req).email);
    return { ok: true };
  }
}
