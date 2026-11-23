import {
  type CategoryDto,
  type ProductDetailDto,
  type ProductListItemDto,
  catalogQuerySchema,
  productListQuerySchema,
  slugParamSchema,
} from '@3dmini/contracts';
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/http.js';
import { ProblemException } from '../../common/problem.js';
import { MarketsService } from '../markets/markets.service.js';
import { CatalogRepository } from './catalog.repository.js';

@Controller()
@UseGuards(RateLimitGuard)
export class CatalogController {
  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Inject(MarketsService) private readonly marketsService: MarketsService,
  ) {}

  @Get('categories')
  categories(
    @Query({ schema: catalogQuerySchema }) query: z.infer<typeof catalogQuerySchema>,
  ): Promise<CategoryDto[]> {
    return this.repo.listCategories(query.locale);
  }

  @Get('categories/:slug')
  async category(
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: catalogQuerySchema }) query: z.infer<typeof catalogQuerySchema>,
  ): Promise<CategoryDto> {
    const category = await this.repo.findCategory(query.locale, { slug });
    if (!category)
      throw ProblemException.notFound(`Category ${slug} not found`).withCode('category_not_found');
    return category;
  }

  @Get('products')
  async products(
    @Req() request: FastifyRequest,
    @Query({ schema: productListQuerySchema }) query: z.infer<typeof productListQuerySchema>,
  ): Promise<{
    items: ProductListItemDto[];
    total: number;
    limit: number;
    offset: number;
    currency: string;
  }> {
    const market = await this.marketsService.forRequest(request, query.country);
    const result = await this.repo.listProducts({
      locale: query.locale,
      currency: market.currency,
      categoryKey: query.category,
      limit: query.limit,
      offset: query.offset,
      sort: query.sort,
    });
    return { ...result, limit: query.limit, offset: query.offset, currency: market.currency };
  }

  @Get('products/:slug')
  async product(
    @Req() request: FastifyRequest,
    @Param('slug', { schema: slugParamSchema }) slug: string,
    @Query({ schema: catalogQuerySchema }) query: z.infer<typeof catalogQuerySchema>,
  ): Promise<ProductDetailDto> {
    const market = await this.marketsService.forRequest(request, query.country);
    const product = await this.repo.getProduct(query.locale, slug, market.currency);
    if (!product)
      throw ProblemException.notFound(`Product ${slug} not found`).withCode('product_not_found');
    return product;
  }

  /**
   * Anonymous page view counter for the admin "Trends" view: no cookies, no identifiers, only
   * +1 on a per-day row. Bots are ignored; a per-IP rate limit caps inflation.
   */
  @Post('products/:slug/view')
  @HttpCode(204)
  @RateLimit('product-view', 30)
  async view(
    @Req() request: FastifyRequest,
    @Param('slug', { schema: slugParamSchema }) slug: string,
  ): Promise<void> {
    const ua = request.headers['user-agent'] ?? '';
    if (!ua || BOT_UA.test(ua)) return;
    await this.repo.countView(slug);
  }
}

const BOT_UA =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|k6/i;
