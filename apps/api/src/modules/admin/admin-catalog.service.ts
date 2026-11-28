import {
  type AdminCategoryInput,
  type AdminPricesInput,
  type AdminProductInput,
  type AdminVariantInput,
  CURRENCIES,
  type StockAdjustmentInput,
  type ThemeTokens,
  checkThemeContrast,
} from '@3dmini/contracts';
import {
  type DbHandle,
  type Executor,
  categories,
  categoryThemes,
  categoryTranslations,
  inventoryLevels,
  mediaAssets,
  priceHistory,
  productMedia,
  productTranslations,
  products,
  publishEvent,
  stockMovements,
  variantPrices,
  variants,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { rethrowDbError } from '../../common/db-errors.js';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';

const toDate = (v: string | null): Date | null => (v ? new Date(v) : null);

/** Admin write model of the catalog context (S1). Every mutation is audited. */
@Injectable()
export class AdminCatalogService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  // ---------------------------------------------------------------- categories
  async listCategories() {
    const rows = await this.db
      .select({
        id: categories.id,
        key: categories.slug,
        position: categories.position,
        themeKey: categories.themeKey,
        isPlaceholder: categories.isPlaceholder,
        publishAt: categories.publishAt,
        unpublishAt: categories.unpublishAt,
        namePl: categoryTranslations.name,
        products: sql<number>`(select count(*)::int from ${products} where ${products.categoryId} = ${categories.id})`,
      })
      .from(categories)
      .leftJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, 'pl'),
        ),
      )
      .orderBy(asc(categories.position))
      .limit(500);
    return rows;
  }

  async getCategory(id: string) {
    const [row] = await this.db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!row) throw ProblemException.notFound('Category not found');
    const [translations, theme] = await Promise.all([
      this.db.select().from(categoryTranslations).where(eq(categoryTranslations.categoryId, id)),
      this.db.select().from(categoryThemes).where(eq(categoryThemes.categoryId, id)).limit(1),
    ]);
    return {
      id: row.id,
      key: row.slug,
      position: row.position,
      themeKey: row.themeKey,
      theme: theme[0]?.tokens ?? null,
      atmosphere: row.atmospherePreset,
      publishAt: row.publishAt,
      unpublishAt: row.unpublishAt,
      isPlaceholder: row.isPlaceholder,
      translations: Object.fromEntries(
        translations.map((t) => [
          t.locale,
          { name: t.name, slug: t.slug, description: t.description ?? '' },
        ]),
      ),
    };
  }

  private assertTheme(theme: ThemeTokens | null): void {
    if (!theme) return;
    const issues = checkThemeContrast(theme);
    if (issues.length > 0) {
      throw ProblemException.unprocessable(
        'Theme fails WCAG 2.2 AA contrast',
        issues.map((message) => ({ path: 'theme', message })),
      );
    }
  }

  private async writeCategoryDetails(tx: Executor, id: string, input: AdminCategoryInput) {
    await tx.delete(categoryTranslations).where(eq(categoryTranslations.categoryId, id));
    await tx.insert(categoryTranslations).values(
      (['pl', 'en'] as const).map((locale) => ({
        categoryId: id,
        locale,
        name: input.translations[locale].name,
        slug: input.translations[locale].slug,
        description: input.translations[locale].description,
      })),
    );
    await tx.delete(categoryThemes).where(eq(categoryThemes.categoryId, id));
    if (input.theme)
      await tx.insert(categoryThemes).values({ categoryId: id, tokens: input.theme });
  }

  async createCategory(input: AdminCategoryInput, actor: string): Promise<{ id: string }> {
    this.assertTheme(input.theme);
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(categories)
          .values({
            slug: input.key,
            position: input.position,
            themeKey: input.themeKey,
            atmospherePreset: input.atmosphere,
            publishAt: toDate(input.publishAt),
            unpublishAt: toDate(input.unpublishAt),
            isPlaceholder: input.isPlaceholder,
          })
          .returning({ id: categories.id });
        if (!row) throw new Error('insert failed');
        await this.writeCategoryDetails(tx, row.id, input);
        await this.audit.record(tx, {
          actor,
          action: 'category.created',
          entity: 'category',
          entityId: row.id,
          diff: input,
        });
        return row;
      });
    } catch (error) {
      return rethrowDbError(error, 'Category');
    }
  }

  async updateCategory(id: string, input: AdminCategoryInput, actor: string): Promise<void> {
    this.assertTheme(input.theme);
    try {
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(categories)
          .set({
            slug: input.key,
            position: input.position,
            themeKey: input.themeKey,
            atmospherePreset: input.atmosphere,
            publishAt: toDate(input.publishAt),
            unpublishAt: toDate(input.unpublishAt),
            isPlaceholder: input.isPlaceholder,
          })
          .where(eq(categories.id, id))
          .returning({ id: categories.id });
        if (updated.length === 0) throw ProblemException.notFound('Category not found');
        await this.writeCategoryDetails(tx, id, input);
        await this.audit.record(tx, {
          actor,
          action: 'category.updated',
          entity: 'category',
          entityId: id,
          diff: input,
        });
      });
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      rethrowDbError(error, 'Category');
    }
  }

  async deleteCategory(id: string, actor: string): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const deleted = await tx
          .delete(categories)
          .where(eq(categories.id, id))
          .returning({ key: categories.slug });
        if (deleted.length === 0) throw ProblemException.notFound('Category not found');
        await this.audit.record(tx, {
          actor,
          action: 'category.deleted',
          entity: 'category',
          entityId: id,
          diff: deleted[0],
        });
      });
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      rethrowDbError(error, 'Category (it still has products)');
    }
  }

  // ------------------------------------------------------------------ products
  async listProducts(q: {
    q?: string | undefined;
    category?: string | undefined;
    status?: string | undefined;
    limit: number;
    offset: number;
  }) {
    const conditions = [
      q.q
        ? or(ilike(productTranslations.name, `%${q.q}%`), ilike(products.slug, `%${q.q}%`))
        : undefined,
      q.category ? eq(products.categoryId, q.category) : undefined,
      q.status ? eq(products.status, q.status) : undefined,
    ];
    const where = and(...conditions);
    const rows = await this.db
      .select({
        id: products.id,
        key: products.slug,
        name: productTranslations.name,
        status: products.status,
        productType: products.productType,
        availability: products.availability,
        isPlaceholder: products.isPlaceholder,
        categoryName: categoryTranslations.name,
        variants: sql<number>`(select count(*)::int from ${variants} where ${variants.productId} = ${products.id})`,
        onHand: sql<number>`(select coalesce(sum(il.on_hand), 0)::int from inventory_levels il join variants v on v.id = il.variant_id where v.product_id = ${products.id})`,
        reserved: sql<number>`(select coalesce(sum(il.reserved), 0)::int from inventory_levels il join variants v on v.id = il.variant_id where v.product_id = ${products.id})`,
        minPricePln: sql<
          number | null
        >`(select min(vp.amount_minor) from variant_prices vp join variants v on v.id = vp.variant_id where v.product_id = ${products.id} and vp.currency = 'PLN')`.mapWith(
          (v: string | null) => (v === null ? null : Number(v)),
        ),
        posterUrl: sql<
          string | null
        >`(select m.url from product_media pm join media_assets m on m.id = pm.media_id where pm.product_id = ${products.id} and m.kind = 'poster' order by pm.position limit 1)`,
        hasModel: sql<boolean>`exists(select 1 from product_media pm join media_assets m on m.id = pm.media_id where pm.product_id = ${products.id} and m.kind = 'glb')`,
      })
      .from(products)
      .leftJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .leftJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, products.categoryId),
          eq(categoryTranslations.locale, 'pl'),
        ),
      )
      .where(where)
      .orderBy(asc(products.position), asc(products.createdAt))
      .limit(q.limit)
      .offset(q.offset);
    const [total] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .leftJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .where(where);
    return { items: rows, total: total?.count ?? 0 };
  }

  async getProduct(id: string) {
    const [row] = await this.db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!row) throw ProblemException.notFound('Product not found');
    const [translations, variantRows, media] = await Promise.all([
      this.db.select().from(productTranslations).where(eq(productTranslations.productId, id)),
      this.db
        .select({
          id: variants.id,
          sku: variants.sku,
          scaleMm: variants.scaleMm,
          finish: variants.finish,
          taxClass: variants.taxClass,
          position: variants.position,
          onHand: inventoryLevels.onHand,
          reserved: inventoryLevels.reserved,
        })
        .from(variants)
        .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
        .where(eq(variants.productId, id))
        .orderBy(asc(variants.position)),
      this.db
        .select({
          id: mediaAssets.id,
          kind: mediaAssets.kind,
          url: mediaAssets.url,
          width: mediaAssets.width,
          height: mediaAssets.height,
          altPl: mediaAssets.altPl,
          altEn: mediaAssets.altEn,
          bytes: mediaAssets.bytes,
          mime: mediaAssets.mime,
          isPlaceholder: mediaAssets.isPlaceholder,
          status: mediaAssets.status,
          lowUrl: mediaAssets.lowUrl,
          processing: mediaAssets.processing,
          processingError: mediaAssets.processingError,
          position: productMedia.position,
        })
        .from(productMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
        .where(eq(productMedia.productId, id))
        .orderBy(asc(productMedia.position)),
    ]);
    const ids = variantRows.map((v) => v.id);
    const prices = ids.length
      ? await this.db.select().from(variantPrices).where(inArray(variantPrices.variantId, ids))
      : [];
    return {
      id: row.id,
      key: row.slug,
      categoryId: row.categoryId,
      productType: row.productType,
      availability: row.availability,
      status: row.status,
      partCount: row.partCount,
      assemblyRequired: row.assemblyRequired,
      editionSize: row.editionSize,
      craftSpecs: row.craftSpecs,
      atmosphere: row.atmosphere,
      position: row.position,
      publishAt: row.publishAt,
      unpublishAt: row.unpublishAt,
      isPlaceholder: row.isPlaceholder,
      translations: Object.fromEntries(
        translations.map((t) => [
          t.locale,
          { name: t.name, slug: t.slug, description: t.description, series: t.series ?? '' },
        ]),
      ),
      variants: variantRows.map((v) => ({
        ...v,
        onHand: v.onHand ?? 0,
        reserved: v.reserved ?? 0,
        prices: Object.fromEntries(
          prices
            .filter((p) => p.variantId === v.id)
            .map((p) => [
              p.currency,
              { amountMinor: p.amountMinor, compareAtMinor: p.compareAtMinor },
            ]),
        ),
      })),
      media,
    };
  }

  private async writeProductTranslations(tx: Executor, id: string, input: AdminProductInput) {
    await tx.delete(productTranslations).where(eq(productTranslations.productId, id));
    await tx.insert(productTranslations).values(
      (['pl', 'en'] as const).map((locale) => ({
        productId: id,
        locale,
        name: input.translations[locale].name,
        slug: input.translations[locale].slug,
        description: input.translations[locale].description,
        series: input.translations[locale].series || null,
      })),
    );
  }

  private productValues(input: AdminProductInput) {
    return {
      slug: input.key,
      categoryId: input.categoryId,
      productType: input.productType,
      availability: input.availability,
      status: input.status,
      partCount: input.partCount,
      assemblyRequired: input.assemblyRequired,
      editionSize: input.productType === 'limited' ? input.editionSize : null,
      craftSpecs: input.craftSpecs,
      atmosphere: input.atmosphere,
      position: input.position,
      publishAt: toDate(input.publishAt),
      unpublishAt: toDate(input.unpublishAt),
      isPlaceholder: input.isPlaceholder,
    };
  }

  async createProduct(input: AdminProductInput, actor: string): Promise<{ id: string }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(products)
          .values(this.productValues(input))
          .returning({ id: products.id });
        if (!row) throw new Error('insert failed');
        await this.writeProductTranslations(tx, row.id, input);
        await this.audit.record(tx, {
          actor,
          action: 'product.created',
          entity: 'product',
          entityId: row.id,
          diff: input,
        });
        if (input.status === 'active')
          await publishEvent(tx, 'catalog.product_published', row.id, { productId: row.id });
        return row;
      });
    } catch (error) {
      return rethrowDbError(error, 'Product (key or slug)');
    }
  }

  async updateProduct(id: string, input: AdminProductInput, actor: string): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const [before] = await tx
          .select({ status: products.status })
          .from(products)
          .where(eq(products.id, id))
          .limit(1);
        if (!before) throw ProblemException.notFound('Product not found');
        await tx.update(products).set(this.productValues(input)).where(eq(products.id, id));
        await this.writeProductTranslations(tx, id, input);
        await this.audit.record(tx, {
          actor,
          action: 'product.updated',
          entity: 'product',
          entityId: id,
          diff: input,
        });
        if (input.status === 'active')
          await publishEvent(tx, 'catalog.product_published', id, { productId: id });
        else if (before.status === 'active')
          await publishEvent(tx, 'catalog.product_unpublished', id, { productId: id });
      });
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      rethrowDbError(error, 'Product (key or slug)');
    }
  }

  /** Drafts are deleted; anything that was ever active is archived (keeps history and orders). */
  async deleteProduct(id: string, actor: string): Promise<{ result: 'deleted' | 'archived' }> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: products.status })
        .from(products)
        .where(eq(products.id, id))
        .limit(1);
      if (!row) throw ProblemException.notFound('Product not found');
      if (row.status === 'draft') {
        await tx.delete(products).where(eq(products.id, id));
        await this.audit.record(tx, {
          actor,
          action: 'product.deleted',
          entity: 'product',
          entityId: id,
        });
        return { result: 'deleted' as const };
      }
      await tx.update(products).set({ status: 'archived' }).where(eq(products.id, id));
      await this.audit.record(tx, {
        actor,
        action: 'product.archived',
        entity: 'product',
        entityId: id,
      });
      await publishEvent(tx, 'catalog.product_unpublished', id, { productId: id });
      return { result: 'archived' as const };
    });
  }

  // ------------------------------------------------------------------ variants
  async createVariant(
    productId: string,
    input: AdminVariantInput,
    actor: string,
  ): Promise<{ id: string }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(variants)
          .values({ productId, ...input })
          .returning({ id: variants.id });
        if (!row) throw new Error('insert failed');
        await tx.insert(inventoryLevels).values({ variantId: row.id, onHand: 0, reserved: 0 });
        await this.audit.record(tx, {
          actor,
          action: 'variant.created',
          entity: 'variant',
          entityId: row.id,
          diff: { productId, ...input },
        });
        return row;
      });
    } catch (error) {
      return rethrowDbError(error, 'Variant (SKU)');
    }
  }

  async updateVariant(id: string, input: AdminVariantInput, actor: string): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(variants)
          .set(input)
          .where(eq(variants.id, id))
          .returning({ id: variants.id });
        if (updated.length === 0) throw ProblemException.notFound('Variant not found');
        await this.audit.record(tx, {
          actor,
          action: 'variant.updated',
          entity: 'variant',
          entityId: id,
          diff: input,
        });
      });
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      rethrowDbError(error, 'Variant (SKU)');
    }
  }

  async deleteVariant(id: string, actor: string): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const [level] = await tx
          .select()
          .from(inventoryLevels)
          .where(eq(inventoryLevels.variantId, id))
          .limit(1);
        if (level && level.reserved > 0)
          throw ProblemException.conflict('Variant has active reservations');
        const deleted = await tx
          .delete(variants)
          .where(eq(variants.id, id))
          .returning({ sku: variants.sku });
        if (deleted.length === 0) throw ProblemException.notFound('Variant not found');
        await this.audit.record(tx, {
          actor,
          action: 'variant.deleted',
          entity: 'variant',
          entityId: id,
          diff: deleted[0],
        });
      });
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      rethrowDbError(error, 'Variant (it is referenced by orders)');
    }
  }

  /**
   * Sets gross prices per currency. Every changed amount is appended to price_history (Omnibus
   * lowest-30-day price) and published as pricing.price_changed in the same transaction.
   */
  async setPrices(variantId: string, input: AdminPricesInput, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [variant] = await tx
        .select({ id: variants.id })
        .from(variants)
        .where(eq(variants.id, variantId))
        .limit(1);
      if (!variant) throw ProblemException.notFound('Variant not found');
      const current = await tx
        .select()
        .from(variantPrices)
        .where(eq(variantPrices.variantId, variantId));
      for (const currency of CURRENCIES) {
        if (!(currency in input)) continue;
        const next = input[currency];
        const before = current.find((p) => p.currency === currency);
        if (next === null || next === undefined) {
          if (before)
            await tx
              .delete(variantPrices)
              .where(
                and(eq(variantPrices.variantId, variantId), eq(variantPrices.currency, currency)),
              );
          continue;
        }
        await tx
          .insert(variantPrices)
          .values({
            variantId,
            currency,
            amountMinor: next.amountMinor,
            compareAtMinor: next.compareAtMinor,
          })
          .onConflictDoUpdate({
            target: [variantPrices.variantId, variantPrices.currency],
            set: {
              amountMinor: next.amountMinor,
              compareAtMinor: next.compareAtMinor,
              updatedAt: new Date(),
            },
          });
        if (!before || before.amountMinor !== next.amountMinor) {
          await tx
            .insert(priceHistory)
            .values({ variantId, currency, amountMinor: next.amountMinor });
          await publishEvent(tx, 'pricing.price_changed', variantId, {
            variantId,
            currency,
            oldAmountMinor: before?.amountMinor ?? null,
            newAmountMinor: next.amountMinor,
          });
        }
      }
      await this.audit.record(tx, {
        actor,
        action: 'variant.prices_set',
        entity: 'variant',
        entityId: variantId,
        diff: input,
      });
    });
  }

  /** Stock change with a reason code; never below the reserved quantity (CHECK + condition). */
  async adjustStock(
    variantId: string,
    input: StockAdjustmentInput,
    actor: string,
  ): Promise<{ onHand: number }> {
    return this.db.transaction(async (tx) => {
      const updated = await tx
        .update(inventoryLevels)
        .set({ onHand: sql`${inventoryLevels.onHand} + ${input.delta}` })
        .where(
          and(
            eq(inventoryLevels.variantId, variantId),
            sql`${inventoryLevels.onHand} + ${input.delta} >= ${inventoryLevels.reserved}`,
          ),
        )
        .returning({ onHand: inventoryLevels.onHand });
      const row = updated[0];
      if (!row) {
        const [exists] = await tx
          .select({ id: inventoryLevels.variantId })
          .from(inventoryLevels)
          .where(eq(inventoryLevels.variantId, variantId))
          .limit(1);
        if (!exists) throw ProblemException.notFound('Variant not found');
        throw ProblemException.conflict(
          'Stock would fall below zero or below the reserved quantity',
        );
      }
      await tx.insert(stockMovements).values({
        variantId,
        delta: input.delta,
        onHandAfter: row.onHand,
        reason: input.reason,
        note: input.note ?? null,
        actor,
      });
      await this.audit.record(tx, {
        actor,
        action: 'stock.adjusted',
        entity: 'variant',
        entityId: variantId,
        diff: input,
      });
      return row;
    });
  }

  /** All variants with stock (inventory view, low-stock first). */
  async stockOverview() {
    return this.db
      .select({
        variantId: variants.id,
        productId: products.id,
        sku: variants.sku,
        scaleMm: variants.scaleMm,
        finish: variants.finish,
        name: productTranslations.name,
        status: products.status,
        availability: products.availability,
        onHand: inventoryLevels.onHand,
        reserved: inventoryLevels.reserved,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .leftJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .orderBy(asc(sql`${inventoryLevels.onHand} - ${inventoryLevels.reserved}`), asc(variants.sku))
      .limit(2000);
  }

  async stockMovements(variantId: string) {
    return this.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.variantId, variantId))
      .orderBy(desc(stockMovements.createdAt))
      .limit(100);
  }
}
