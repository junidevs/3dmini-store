import {
  type AdminReviewModeration,
  REVIEWABLE_LINE_STATUSES,
  type ReviewDto,
  type ReviewInput,
  type ReviewList,
  type ReviewableItem,
  type ReviewStatus,
} from '@3dmini/contracts';
import {
  type DbHandle,
  customers,
  mediaAssets,
  orderLines,
  orders,
  productMedia,
  productReviews,
  productTranslations,
  products,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';

interface Customer {
  id: string;
  email: string;
  name: string | null;
}

const FINISH_LABEL = {
  pl: { painted: 'malowana', unpainted: 'surowa żywica' },
  en: { painted: 'painted', unpainted: 'raw resin' },
} as const;

/**
 * Verified-purchase reviews (ADR-0030). This module is the only writer of `product_reviews`;
 * it reads orders to prove the purchase. New and edited reviews wait for moderation.
 */
@Injectable()
export class ReviewsService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CatalogRepository) private readonly catalog: CatalogRepository,
  ) {}

  private get db() {
    return this.handle.db;
  }

  /** Lines of the customer's orders (by account or by e-mail) that were shipped or delivered. */
  private purchasedLines(customer: Customer, productIds?: string[]) {
    return this.db
      .select({
        lineId: orderLines.id,
        productId: orderLines.productId,
        scaleMm: orderLines.scaleMm,
        finish: orderLines.finish,
        orderNumber: orders.number,
        boughtAt: orders.createdAt,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(
        and(
          or(eq(orders.customerId, customer.id), eq(orders.email, customer.email)),
          inArray(orderLines.status, [...REVIEWABLE_LINE_STATUSES]),
          productIds?.length ? inArray(orderLines.productId, productIds) : undefined,
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(200);
  }

  async published(productId: string, opts: { limit: number; offset: number }): Promise<ReviewList> {
    const where = and(
      eq(productReviews.productId, productId),
      eq(productReviews.status, 'published'),
    );
    const [rows, summary] = await Promise.all([
      this.db
        .select()
        .from(productReviews)
        .where(where)
        .orderBy(desc(productReviews.createdAt))
        .limit(opts.limit)
        .offset(opts.offset),
      this.catalog.ratingSummary(productId),
    ]);
    return {
      summary,
      total: summary?.count ?? 0,
      items: rows.map((r): ReviewDto => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        displayName: r.displayName,
        locale: r.locale === 'en' ? 'en' : 'pl',
        variant: r.variantLabel,
        verified: true,
        createdAt: r.createdAt.toISOString(),
        reply: r.reply,
      })),
    };
  }

  async reviewable(customer: Customer, locale: 'pl' | 'en'): Promise<ReviewableItem[]> {
    const lines = await this.purchasedLines(customer);
    // One entry per product (the newest purchase).
    const byProduct = new Map<string, (typeof lines)[number]>();
    for (const l of lines) if (!byProduct.has(l.productId)) byProduct.set(l.productId, l);
    const ids = [...byProduct.keys()];
    if (ids.length === 0) return [];
    const [names, posters, reviews] = await Promise.all([
      this.db
        .select({
          productId: productTranslations.productId,
          slug: productTranslations.slug,
          name: productTranslations.name,
        })
        .from(productTranslations)
        .innerJoin(products, eq(products.id, productTranslations.productId))
        .where(
          and(inArray(productTranslations.productId, ids), eq(productTranslations.locale, locale)),
        ),
      this.db
        .select({ productId: productMedia.productId, url: mediaAssets.url })
        .from(productMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
        .where(and(inArray(productMedia.productId, ids), eq(mediaAssets.kind, 'poster'))),
      this.db
        .select()
        .from(productReviews)
        .where(
          and(eq(productReviews.customerId, customer.id), inArray(productReviews.productId, ids)),
        ),
    ]);
    return ids.flatMap((productId): ReviewableItem[] => {
      const line = byProduct.get(productId);
      const name = names.find((n) => n.productId === productId);
      if (!line || !name) return [];
      const review = reviews.find((r) => r.productId === productId);
      return [
        {
          productId,
          slug: name.slug,
          name: name.name,
          posterUrl: posters.find((p) => p.productId === productId)?.url ?? null,
          orderNumber: line.orderNumber,
          boughtAt: line.boughtAt.toISOString(),
          review: review
            ? {
                rating: review.rating,
                title: review.title,
                body: review.body,
                status: review.status as ReviewStatus,
              }
            : null,
        },
      ];
    });
  }

  /** Creates or edits the customer's review of a bought product; it goes back to moderation. */
  async submit(
    customer: Customer,
    input: ReviewInput,
  ): Promise<{ id: string; status: ReviewStatus }> {
    const [line] = await this.purchasedLines(customer, [input.productId]);
    if (!line)
      throw ProblemException.forbidden('Only customers whose order shipped can review').withCode(
        'review_not_allowed',
      );
    const finish = line.finish === 'painted' ? 'painted' : 'unpainted';
    const values = {
      productId: input.productId,
      customerId: customer.id,
      orderLineId: line.lineId,
      rating: input.rating,
      title: input.title,
      body: input.body,
      displayName: input.displayName,
      locale: input.locale,
      variantLabel: `${String(line.scaleMm)} mm · ${FINISH_LABEL[input.locale][finish]}`,
      status: 'pending' as const,
      moderatedAt: null,
      moderatedBy: null,
    };
    try {
      const [row] = await this.db
        .insert(productReviews)
        .values(values)
        .onConflictDoUpdate({
          target: [productReviews.customerId, productReviews.productId],
          set: { ...values, updatedAt: sql`now()` },
        })
        .returning({ id: productReviews.id });
      if (!row) throw new Error('review insert failed');
      return { id: row.id, status: 'pending' };
    } catch (error) {
      // The same order line reviewed from another account (shared e-mail orders).
      if ((error as { code?: string }).code === '23505')
        throw ProblemException.conflict('This purchase already has a review').withCode(
          'review_exists',
        );
      throw error;
    }
  }

  // ------------------------------------------------------------------ admin
  async adminList(status: ReviewStatus | 'all', limit: number, offset: number) {
    const where = status === 'all' ? undefined : eq(productReviews.status, status);
    const [rows, total] = await Promise.all([
      this.db
        .select({
          id: productReviews.id,
          productId: productReviews.productId,
          productName: productTranslations.name,
          rating: productReviews.rating,
          title: productReviews.title,
          body: productReviews.body,
          displayName: productReviews.displayName,
          email: customers.email,
          variant: productReviews.variantLabel,
          status: productReviews.status,
          reply: productReviews.reply,
          moderationNote: productReviews.moderationNote,
          moderatedBy: productReviews.moderatedBy,
          createdAt: productReviews.createdAt,
        })
        .from(productReviews)
        .leftJoin(customers, eq(customers.id, productReviews.customerId))
        .leftJoin(
          productTranslations,
          and(
            eq(productTranslations.productId, productReviews.productId),
            eq(productTranslations.locale, 'pl'),
          ),
        )
        .where(where)
        .orderBy(desc(productReviews.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(productReviews)
        .where(where),
    ]);
    return { items: rows, total: total[0]?.count ?? 0 };
  }

  async moderate(id: string, input: AdminReviewModeration, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(productReviews)
        .set({
          status: input.status,
          reply: input.reply || null,
          moderationNote: input.note || null,
          moderatedBy: actor,
          moderatedAt: sql`now()`,
          updatedAt: sql`now()`,
        })
        .where(eq(productReviews.id, id))
        .returning({ productId: productReviews.productId });
      if (updated.length === 0) throw ProblemException.notFound('Review not found');
      await this.audit.record(tx, {
        actor,
        action: `review.${input.status}`,
        entity: 'review',
        entityId: id,
        diff: input,
      });
    });
  }
}
