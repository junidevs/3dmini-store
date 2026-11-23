import {
  type PageDto,
  catalogQuerySchema,
  pageKeySchema,
  parseBlocksLenient,
} from '@3dmini/contracts';
import { type DbHandle, pageVersions, pages } from '@3dmini/db';
import { Controller, Get, Inject, Logger, Param, Query } from '@nestjs/common';
import { and, desc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';

@Controller('pages')
export class PagesController {
  private readonly logger = new Logger(PagesController.name);

  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  @Get(':key')
  async page(
    @Param('key', { schema: pageKeySchema }) key: string,
    @Query({ schema: catalogQuerySchema }) query: z.infer<typeof catalogQuerySchema>,
  ): Promise<PageDto> {
    const [row] = await this.handle.db
      .select({ blocks: pageVersions.blocks, isPlaceholder: pageVersions.isPlaceholder })
      .from(pageVersions)
      .innerJoin(pages, eq(pages.id, pageVersions.pageId))
      .where(
        and(
          eq(pages.key, key),
          eq(pageVersions.locale, query.locale),
          eq(pageVersions.status, 'published'),
          or(isNull(pages.publishAt), lte(pages.publishAt, sql`now()`)),
          or(isNull(pages.unpublishAt), gt(pages.unpublishAt, sql`now()`)),
        ),
      )
      .orderBy(desc(pageVersions.version))
      .limit(1);
    if (!row) throw ProblemException.notFound(`Page ${key} not found`).withCode('page_not_found');
    const { blocks, rejected } = parseBlocksLenient(row.blocks);
    if (rejected > 0)
      this.logger.warn(`page ${key}/${query.locale}: ${rejected} invalid block(s) skipped`);
    return { key, locale: query.locale, blocks, isPlaceholder: row.isPlaceholder };
  }
}
