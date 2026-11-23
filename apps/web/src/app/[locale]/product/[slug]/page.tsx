import { Badge, PriceTag, themeCss } from '@3dmini/ui';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { type AppLocale, hrefFor } from '../../../../i18n/routing';
import { ApiNotFound, api } from '../../../../lib/api';
import { ProductViewer } from '../../../../components/product-viewer';
import { AddToCart } from '../../../../components/cart';
import {
  ArButtons,
  DropCountdown,
  StockAlertForm,
  WishlistButton,
} from '../../../../components/product-extras';
import { TrackView, ViewPing } from '../../../../components/track-view';

type Params = Promise<{ locale: AppLocale; slug: string }>;

const SITE = process.env.APP_URL ?? 'http://localhost:3000';

/** schema.org Product + Offer per variant (MASTER_PROMPT <seo_and_analytics>). */
function productJsonLd(product: Awaited<ReturnType<typeof api.product>>, locale: AppLocale) {
  const url = `${SITE}${hrefFor(locale, 'product', product.slug)}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description.slice(0, 500),
    sku: product.variants[0]?.sku,
    image: product.media.filter((m) => m.kind !== 'glb').map((m) => `${SITE}${m.url}`),
    category: product.category.name,
    offers: product.variants
      .filter((v) => v.price)
      .map((v) => ({
        '@type': 'Offer',
        sku: v.sku,
        url,
        priceCurrency: v.price?.current.currency,
        price: ((v.price?.current.amountMinor ?? 0) / 100).toFixed(2),
        availability:
          product.availability === 'preorder'
            ? 'https://schema.org/PreOrder'
            : v.available > 0 || product.availability === 'made_to_order'
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          applicableCountry: 'PL',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 14,
          returnMethod: 'https://schema.org/ReturnByMail',
        },
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PL' },
        },
      })),
  };
}

function breadcrumbJsonLd(product: Awaited<ReturnType<typeof api.product>>, locale: AppLocale) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: product.category.name,
        item: `${SITE}${hrefFor(locale, 'category', product.category.slug)}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: product.name,
        item: `${SITE}${hrefFor(locale, 'product', product.slug)}`,
      },
    ],
  };
}

async function load(locale: AppLocale, slug: string) {
  try {
    return await api.product(locale, slug);
  } catch (error) {
    if (error instanceof ApiNotFound) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await load(locale, slug);
  return { title: product.name, description: product.description.slice(0, 160) };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  const [product, t, tv, settings, nonce] = await Promise.all([
    load(locale, slug),
    getTranslations('product'),
    getTranslations('viewer'),
    api.publicSettings(),
    headers().then((h) => h.get('x-nonce') ?? undefined),
  ]);
  const intlLocale = locale === 'pl' ? 'pl-PL' : 'en-IE';
  const priceLabels = { lowest30d: t('lowest30d'), regular: t('regular') };
  const css = product.category.theme
    ? themeCss(product.category.key, product.category.theme)
    : null;
  const specs = product.craftSpecs;
  const gallery = product.media.filter((m) => m.kind === 'poster' || m.kind === 'image');
  const model = product.media.find((m) => m.kind === 'glb');
  const poster = product.media.find((m) => m.kind === 'poster') ?? gallery[0];
  const scales = [...new Set(product.variants.map((v) => v.scaleMm))].sort((a, b) => a - b);
  const viewerLabels = {
    show3d: tv('show3d'),
    loading: tv('loading'),
    error: tv('error'),
    raw: tv('raw'),
    painted: tv('painted'),
    rotateLeft: tv('rotateLeft'),
    rotateRight: tv('rotateRight'),
    zoomIn: tv('zoomIn'),
    zoomOut: tv('zoomOut'),
    reset: tv('reset'),
    height: tv('height'),
    quality: tv('quality'),
    description: tv('description'),
  };

  return (
    <div
      data-theme-id={css ? product.category.key : undefined}
      className="bg-bg text-ink -mx-4 rounded-lg px-4 py-8 md:-mx-8 md:px-8"
    >
      {css ? <style nonce={nonce}>{css}</style> : null}
      <script
        type="application/ld+json"
        nonce={nonce}
        // JSON-LD from our own data; '<' escaped so the payload cannot close the script tag.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            productJsonLd(product, locale),
            breadcrumbJsonLd(product, locale),
          ]).replace(/</g, '\\u003c'),
        }}
      />
      <TrackView event="product_view" props={{ product: product.slug }} />
      <ViewPing slug={product.slug} />
      <nav aria-label="breadcrumb" className="text-ink-muted mb-6 text-sm">
        <a href={hrefFor(locale, 'category', product.category.slug)} className="hover:underline">
          {product.category.name}
        </a>
      </nav>
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <div className="grid gap-4 sm:grid-cols-2">
          {model ? (
            <div className="sm:col-span-2">
              <ProductViewer
                src={model.url}
                posterUrl={poster?.url}
                posterAlt={poster?.alt ?? product.name}
                scalesMm={scales}
                labels={viewerLabels}
              />
              <div className="mt-3">
                <ArButtons
                  glbUrl={model.url}
                  usdzUrl={product.media.find((m) => m.kind === 'usdz')?.url}
                  posterUrl={poster?.url}
                  title={product.name}
                />
              </div>
            </div>
          ) : null}
          {gallery
            .filter((m) => !model || m.id !== poster?.id)
            .map((m, i) => (
              <figure key={m.id} className={i === 0 && !model ? 'sm:col-span-2' : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element -- poster is the LCP element; 3D tiers replace it in S2 */}
                <img
                  src={m.url}
                  alt={m.alt}
                  width={m.width}
                  height={m.height}
                  loading={i === 0 && !model ? 'eager' : 'lazy'}
                  fetchPriority={i === 0 && !model ? 'high' : 'auto'}
                  className="bg-tile aspect-[4/5] w-full rounded-lg object-cover"
                />
              </figure>
            ))}
        </div>

        <div className="flex flex-col gap-6 lg:sticky lg:top-6 lg:self-start">
          <div className="flex flex-wrap gap-2">
            {product.isLimited ? <Badge tone="highlight">{t('limited')}</Badge> : null}
            {product.availability === 'preorder' ? (
              <Badge tone="highlight">{t('preorder')}</Badge>
            ) : null}
            {product.availability === 'made_to_order' ? (
              <Badge tone="outline">{t('madeToOrder')}</Badge>
            ) : null}
            {product.isPlaceholder ? <Badge tone="outline">{t('placeholder')}</Badge> : null}
          </div>
          <h1 className="font-display text-4xl font-medium tracking-tight md:text-5xl">
            {product.name}
          </h1>
          {product.priceFrom ? (
            <div>
              <PriceTag
                locale={intlLocale}
                current={product.priceFrom.current}
                compareAt={product.priceFrom.compareAt}
                lowest30d={product.priceFrom.lowest30d}
                prefix={product.variants.length > 1 ? t('from') : undefined}
                labels={priceLabels}
                className="text-2xl"
              />
              <p className="text-ink-muted mt-1 text-xs">
                {settings['tax.regime'] === 'exempt' ? t('vatExemptNote') : t('vatNote')}
              </p>
            </div>
          ) : null}
          <p className="text-ink-muted">{product.description}</p>

          {product.dropAt ? (
            <>
              <DropCountdown at={product.dropAt} />
              <StockAlertForm productId={product.id} kind="drop" />
            </>
          ) : (
            <AddToCart
              variants={product.variants.map((v) => ({
                id: v.id,
                scaleMm: v.scaleMm,
                finish: v.finish,
                priceMinor: v.price?.current.amountMinor ?? null,
                compareAtMinor: v.price?.compareAt?.amountMinor ?? null,
                available: v.available,
              }))}
              currency={product.priceFrom?.current.currency ?? 'PLN'}
              availability={product.availability}
              limitedCap={
                product.isLimited ? Number(settings['drops.max_units_per_customer'] ?? 2) : null
              }
              labels={{ painted: t('painted'), unpainted: t('unpainted'), add: t('addToCart') }}
            />
          )}
          {!product.dropAt &&
          product.availability === 'in_stock' &&
          product.variants.every((v) => v.available === 0) ? (
            <StockAlertForm productId={product.id} kind="back_in_stock" />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <WishlistButton productId={product.id} />
          </div>

          <dl className="tabular border-line grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-4 text-sm">
            <dt className="text-ink-muted">{t('parts')}</dt>
            <dd className="font-mono">{product.partCount}</dd>
            <dt className="text-ink-muted">{t('assembly')}</dt>
            <dd>{product.assemblyRequired ? t('yes') : t('no')}</dd>
          </dl>

          <section aria-labelledby="craft-heading" className="bg-surface grid gap-3 rounded-lg p-5">
            <h2 id="craft-heading" className="font-display text-xl font-medium">
              {t('howMade')}
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {specs.printer ? (
                <>
                  <dt className="text-ink-muted">{t('printer')}</dt>
                  <dd>{specs.printer}</dd>
                </>
              ) : null}
              {specs.resin ? (
                <>
                  <dt className="text-ink-muted">{t('resin')}</dt>
                  <dd>{specs.resin}</dd>
                </>
              ) : null}
              {specs.layerHeightMicrons ? (
                <>
                  <dt className="text-ink-muted">{t('layer')}</dt>
                  <dd className="font-mono">{specs.layerHeightMicrons} µm</dd>
                </>
              ) : null}
              {specs.postProcessing?.length ? (
                <>
                  <dt className="text-ink-muted">{t('postProcessing')}</dt>
                  <dd>{specs.postProcessing.join(', ')}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <p className="border-line text-ink-muted rounded-md border p-3 text-xs">{t('safety')}</p>
        </div>
      </div>
    </div>
  );
}
