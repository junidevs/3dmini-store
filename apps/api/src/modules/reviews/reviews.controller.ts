import { type ReviewInput, reviewInputSchema } from '@3dmini/contracts';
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
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { RateLimit, RateLimitGuard, readCookie } from '../../common/http.js';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { AuthService } from '../identity/auth.service.js';
import { ReviewsService } from './reviews.service.js';

const pageQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(10),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();
const localeQuery = z.object({ locale: z.enum(['pl', 'en']).default('pl') }).strict();

/** Public reviews of a product and the customer's own review flow (ADR-0030). */
@Controller()
@UseGuards(RateLimitGuard)
export class ReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private async me(req: FastifyRequest) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    if (!customer)
      throw ProblemException.unauthorized('Sign in first').withCode('sign_in_required');
    return customer;
  }

  @Get('products/:id/reviews')
  @Header('cache-control', 'public, max-age=60, stale-while-revalidate=300')
  list(
    @Param('id', { schema: z.uuid() }) productId: string,
    @Query({ schema: pageQuery }) query: z.infer<typeof pageQuery>,
  ) {
    return this.reviews.published(productId, query);
  }

  @Get('account/reviews')
  @Header('cache-control', 'no-store')
  async mine(
    @Req() req: FastifyRequest,
    @Query({ schema: localeQuery }) query: z.infer<typeof localeQuery>,
  ) {
    return this.reviews.reviewable(await this.me(req), query.locale);
  }

  @Post('account/reviews')
  @HttpCode(200)
  @RateLimit('reviews', 10)
  async submit(@Req() req: FastifyRequest, @Body({ schema: reviewInputSchema }) body: ReviewInput) {
    return this.reviews.submit(await this.me(req), body);
  }
}
