import {
  type CategoryDto,
  type Currency,
  type Locale,
  type ProductDetailDto,
  type ProductListItemDto,
  type ThemeTokens,
  lowestPriorPrice,
  money,
} from '@3dmini/contracts';
import {
  type DbHandle,
  categories,
  categoryThemes,
  categoryTranslations,
  inventoryLevels,
  mediaAssets,
  priceHistory,
  productMedia,
  productTranslations,
  productViewsDaily,
  products,
  variantPrices,
  variants,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { type SQL, and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { DB } from '../../database/database.module.js';

type Price = NonNullable<ProductListItemDto['priceFrom']>;
type Media = NonNullable<ProductListItemDto['poster']>;

const isPublished = (t: { publishAt: AnyPgColumn; unpublishAt: AnyPgColumn }): SQL =>
  and(
    or(isNull(t.publishAt), lte(t.publishAt, sql`now()`)),
    or(isNull(t.unpublishAt), gt(t.unpublishAt, sql`now()`)),
  ) as SQL;

/** Read model of the catalog context. Queries are bounded (limit <= 100). */
@Injectable()
export class CatalogRepository {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  /** +1 view for today (Warsaw date) on a product found by its key or any localised slug. */
  async countView(slug: string): Promise<void> {
    await this.db.execute(sql`
      insert into ${productViewsDaily} (product_id, day, views)
      select p.id, (now() at time zone 'Europe/Warsaw')::date, 1
      from ${products} p
      where p.status = 'active'
        and (p.slug = ${slug}
          or exists (select 1 from ${productTranslations} t where t.product_id = p.id and t.slug = ${slug}))
      limit 1
      on conflict (product_id, day) do update set views = ${productViewsDaily}.views + 1`);
  }

  private categorySelect() {
    return {
      id: categories.id,
      key: categories.slug,
      slug: categoryTranslations.slug,
      name: categoryTranslations.name,
      description: categoryTranslations.description,
      themeKey: categories.themeKey,
      theme: categoryThemes.tokens,
      isPlaceholder: categories.isPlaceholder,
    };
  }

  private toCategoryDto(row: {
    id: string;
    key: string;
    slug: string;
    name: string;
    description: string | null;
    themeKey: string | null;
    theme: ThemeTokens | null;
    isPlaceholder: boolean;
  }): CategoryDto {
    return { ...row };
  }

  async listCategories(locale: Locale): Promise<CategoryDto[]> {
    const rows = await this.db
      .select(this.categorySelect())
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, locale),
        ),
      )
      .leftJoin(categoryThemes, eq(categoryThemes.categoryId, categories.id))
      .where(isPublished(categories))
      .orderBy(asc(categories.position))
      .limit(100);
    return rows.map((r) => this.toCategoryDto(r));
  }

  async findCategory(
    locale: Locale,
    where: { slug?: string; key?: string; id?: string },
  ): Promise<CategoryDto | null> {
    const filter = where.slug
      ? eq(categoryTranslations.slug, where.slug)
      : where.key
        ? eq(categories.slug, where.key)
        : eq(categories.id, where.id ?? '00000000-0000-0000-0000-000000000000');
    const [row] = await this.db
      .select(this.categorySelect())
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, locale),
        ),
      )
      .leftJoin(categoryThemes, eq(categoryThemes.categoryId, categories.id))
      .where(and(filter, isPublished(categories)))
      .limit(1);
    return row ? this.toCategoryDto(row) : null;
  }

  async listProducts(opts: {
    locale: Locale;
    currency: Currency;
    categoryKey?: string | undefined;
    limit: number;
    offset: number;
    sort?: 'position' | 'newest';
  }): Promise<{ items: ProductListItemDto[]; total: number }> {
    const where = and(
      isPublished(products),
      eq(products.status, 'active'),
      isPublished(categories),
      opts.categoryKey ? eq(categories.slug, opts.categoryKey) : undefined,
    );
    const base = this.db
      .select({
        id: products.id,
        slug: productTranslations.slug,
        name: productTranslations.name,
        categoryKey: categories.slug,
        productType: products.productType,
        availability: products.availability,
        isPlaceholder: products.isPlaceholder,
      })
      .from(products)
      .innerJoin(
        productTranslations,
        and(
          eq(productTranslations.productId, products.id),
          eq(productTranslations.locale, opts.locale),
        ),
      )
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(where);
    const [rows, totalRows] = await Promise.all([
      base
        .orderBy(
          ...(opts.sort === 'newest'
            ? [desc(products.createdAt), asc(products.id)]
            : [asc(categories.position), asc(products.position)]),
        )
        .limit(opts.limit)
        .offset(opts.offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(where),
    ]);
    const ids = rows.map((r) => r.id);
    const [prices, posters] = await Promise.all([
      this.pricesFor(ids, opts.currency),
      this.postersFor(ids, opts.locale),
    ]);
    const items = rows.map((r): ProductListItemDto => {
      const variantPricesForProduct = prices.filter((p) => p.productId === r.id);
      const cheapest = variantPricesForProduct.sort(
        (a, b) => a.price.current.amountMinor - b.price.current.amountMinor,
      )[0];
      return {
        ...r,
        productType: r.productType as ProductListItemDto['productType'],
        availability: r.availability as ProductListItemDto['availability'],
        isLimited: r.productType === 'limited',
        priceFrom: cheapest?.price ?? null,
        poster: posters.get(r.id) ?? null,
      };
    });
    return { items, total: totalRows[0]?.count ?? 0 };
  }

  async getProduct(
    locale: Locale,
    slug: string,
    currency: Currency,
  ): Promise<ProductDetailDto | null> {
    const [row] = await this.db
      .select({
        id: products.id,
        slug: productTranslations.slug,
        name: productTranslations.name,
        description: productTranslations.description,
        categoryId: products.categoryId,
        productType: products.productType,
        availability: products.availability,
        partCount: products.partCount,
        assemblyRequired: products.assemblyRequired,
        craftSpecs: products.craftSpecs,
        isPlaceholder: products.isPlaceholder,
        publishAt: products.publishAt,
      })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .where(
        and(
          or(eq(productTranslations.slug, slug), eq(products.slug, slug)),
          or(
            isPublished(products),
            // Limited drops are announced up to 30 days ahead (countdown + waitlist).
            and(
              eq(products.productType, 'limited'),
              gt(products.publishAt, sql`now()`),
              lte(products.publishAt, sql`now() + interval '30 days'`),
            ),
          ),
          eq(products.status, 'active'),
        ),
      )
      .limit(1);
    if (!row) return null;
    const category = await this.findCategory(locale, { id: row.categoryId });
    if (!category) return null;

    const [variantRows, prices, media] = await Promise.all([
      this.db
        .select({
          id: variants.id,
          sku: variants.sku,
          scaleMm: variants.scaleMm,
          finish: variants.finish,
          onHand: inventoryLevels.onHand,
          reserved: inventoryLevels.reserved,
        })
        .from(variants)
        .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
        .where(eq(variants.productId, row.id))
        .orderBy(asc(variants.position))
        .limit(100),
      this.pricesFor([row.id], currency),
      this.mediaFor(row.id, locale),
    ]);
    const priceByVariant = new Map(prices.map((p) => [p.variantId, p.price]));
    const variantDtos = variantRows.map((v) => ({
      id: v.id,
      sku: v.sku,
      scaleMm: v.scaleMm,
      finish: v.finish as 'unpainted' | 'painted',
      price: priceByVariant.get(v.id) ?? null,
      available: Math.max(0, (v.onHand ?? 0) - (v.reserved ?? 0)),
    }));
    const cheapest = [...variantDtos]
      .filter((v) => v.price)
      .sort((a, b) => (a.price?.current.amountMinor ?? 0) - (b.price?.current.amountMinor ?? 0))[0];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      categoryKey: category.key,
      productType: row.productType as ProductDetailDto['productType'],
      availability: row.availability as ProductDetailDto['availability'],
      isLimited: row.productType === 'limited',
      partCount: row.partCount,
      assemblyRequired: row.assemblyRequired,
      craftSpecs: row.craftSpecs,
      isPlaceholder: row.isPlaceholder,
      priceFrom: cheapest?.price ?? null,
      poster: media.find((m) => m.kind === 'poster') ?? null,
      media,
      variants: variantDtos,
      category,
      dropAt:
        row.publishAt && row.publishAt.getTime() > Date.now() ? row.publishAt.toISOString() : null,
    };
  }

  /** Current price per variant in one currency, with Omnibus lowest prior price on reductions. */
  private async pricesFor(
    productIds: string[],
    currency: Currency,
  ): Promise<{ productId: string; variantId: string; price: Price }[]> {
    if (productIds.length === 0) return [];
    const rows = await this.db
      .select({
        productId: variants.productId,
        variantId: variants.id,
        amountMinor: variantPrices.amountMinor,
        compareAtMinor: variantPrices.compareAtMinor,
      })
      .from(variantPrices)
      .innerJoin(variants, eq(variants.id, variantPrices.variantId))
      .where(and(inArray(variants.productId, productIds), eq(variantPrices.currency, currency)));
    const reduced = rows.filter((r) => r.compareAtMinor !== null).map((r) => r.variantId);
    const history = reduced.length
      ? await this.db
          .select({
            variantId: priceHistory.variantId,
            amountMinor: priceHistory.amountMinor,
            validFrom: priceHistory.validFrom,
          })
          .from(priceHistory)
          .where(
            and(
              inArray(priceHistory.variantId, reduced),
              eq(priceHistory.currency, currency),
              gt(priceHistory.validFrom, sql`now() - interval '400 days'`),
            ),
          )
          .limit(5000)
      : [];
    return rows.map((r) => {
      const lowest =
        r.compareAtMinor === null
          ? null
          : lowestPriorPrice(history.filter((h) => h.variantId === r.variantId));
      return {
        productId: r.productId,
        variantId: r.variantId,
        price: {
          current: money(r.amountMinor, currency),
          compareAt: r.compareAtMinor === null ? null : money(r.compareAtMinor, currency),
          lowest30d: lowest === null ? null : money(lowest, currency),
        },
      };
    });
  }

  private mediaColumns(locale: Locale) {
    return {
      productId: productMedia.productId,
      id: mediaAssets.id,
      kind: mediaAssets.kind,
      url: mediaAssets.url,
      width: mediaAssets.width,
      height: mediaAssets.height,
      alt: locale === 'pl' ? mediaAssets.altPl : mediaAssets.altEn,
      isPlaceholder: mediaAssets.isPlaceholder,
    };
  }

  private async postersFor(productIds: string[], locale: Locale): Promise<Map<string, Media>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.db
      .select(this.mediaColumns(locale))
      .from(productMedia)
      .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
      .where(and(inArray(productMedia.productId, productIds), eq(mediaAssets.kind, 'poster')));
    return new Map(
      rows.map(({ productId, ...m }) => [productId, { ...m, kind: m.kind as Media['kind'] }]),
    );
  }

  private async mediaFor(productId: string, locale: Locale): Promise<Media[]> {
    const rows = await this.db
      .select(this.mediaColumns(locale))
      .from(productMedia)
      .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
      .where(eq(productMedia.productId, productId))
      .orderBy(asc(productMedia.position))
      .limit(50);
    return rows.map(({ productId: _p, ...m }) => ({ ...m, kind: m.kind as Media['kind'] }));
  }
}
