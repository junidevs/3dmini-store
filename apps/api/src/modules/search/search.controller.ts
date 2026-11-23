import { catalogQuerySchema } from '@3dmini/contracts';
import { Controller, Get, Header, Inject, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { MarketsService } from '../markets/markets.service.js';

/**
 * Client-side instant search index (ADR-0013): a small JSON document per locale and market,
 * cached at the edge; the browser builds the MiniSearch index lazily on first use.
 */
@Controller('search')
export class SearchController {
  constructor(
    @Inject(CatalogRepository) private readonly repo: CatalogRepository,
    @Inject(MarketsService) private readonly marketsService: MarketsService,
  ) {}

  @Get('index')
  @Header('cache-control', 'public, max-age=60, stale-while-revalidate=300')
  async index(
    @Req() req: FastifyRequest,
    @Query({ schema: catalogQuerySchema }) q: z.infer<typeof catalogQuerySchema>,
  ) {
    const market = await this.marketsService.forRequest(req, q.country);
    const [{ items }, categories] = await Promise.all([
      this.repo.listProducts({
        locale: q.locale,
        currency: market.currency,
        limit: 1000,
        offset: 0,
      }),
      this.repo.listCategories(q.locale),
    ]);
    const catName = new Map(categories.map((c) => [c.key, c.name]));
    return {
      currency: market.currency,
      generatedAt: new Date().toISOString(),
      documents: items.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        category: catName.get(p.categoryKey) ?? p.categoryKey,
        type: p.productType,
        availability: p.availability,
        priceMinor: p.priceFrom?.current.amountMinor ?? null,
        poster: p.poster?.url ?? null,
      })),
    };
  }
}
