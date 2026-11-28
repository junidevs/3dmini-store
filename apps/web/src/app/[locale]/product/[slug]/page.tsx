import type { ViewerLabels } from '@3dmini/three';
import { ElementalCategoryPill, themeCss } from '@3dmini/ui';
import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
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
import { RatingLine, ReviewsSection } from '../../../../components/reviews';
import { TrackView, ViewPing } from '../../../../components/track-view';
import { env } from '../../../../env';

type Params = Promise<{ locale: AppLocale; slug: string }>;

const SITE = env.APP_URL;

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
    ...(product.rating
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: product.rating.average,
            reviewCount: product.rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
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
  const product = await load(locale, slug);
  const [t, tv, tr, tn, settings, reviews, nonce] = await Promise.all([
    getTranslations('product'),
    getTranslations('viewer'),
    getTranslations('reviews'),
    getTranslations('nav'),
    api.publicSettings(),
    api.reviews(product.id).catch(() => ({ summary: null, items: [], total: 0 })),
    headers().then((h) => h.get('x-nonce') ?? undefined),
  ]);
  const intlLocale = locale === 'pl' ? 'pl-PL' : 'en-IE';
  const css = product.category.theme
    ? themeCss(product.category.key, product.category.theme)
    : null;
  const atm = product.atmosphere;
  const specs = product.craftSpecs;
  const gallery = product.media.filter((m) => m.kind === 'poster' || m.kind === 'image');
  const model = product.media.find((m) => m.kind === 'glb');
  const poster = product.media.find((m) => m.kind === 'poster') ?? gallery[0];
  const scales = [...new Set(product.variants.map((v) => v.scaleMm))].sort((a, b) => a - b);
  const taxNote = settings['tax.regime'] === 'exempt' ? t('vatExemptNote') : t('vatNote');
  const description = product.description.trim();
  const dateFmt = new Intl.DateTimeFormat(intlLocale, { dateStyle: 'medium' });
  const viewerLabels: ViewerLabels = {
    show3d: tv('show3d'),
    loading: tv('loading'),
    error: tv('error'),
    rotateLeft: tv('rotateLeft'),
    rotateRight: tv('rotateRight'),
    zoomIn: tv('zoomIn'),
    zoomOut: tv('zoomOut'),
    reset: tv('reset'),
    height: tv('height'),
    quality: tv('quality'),
    description: tv('description'),
    lighting: tv('lighting'),
    lightCategory: tv('lightCategory'),
    lightStudio: tv('lightStudio'),
    lightRim: tv('lightRim'),
    lightTorch: tv('lightTorch'),
    lightMoon: tv('lightMoon'),
    material: tv('material'),
    materialPbr: tv('materialPbr'),
    materialClay: tv('materialClay'),
    materialWire: tv('materialWire'),
    turntable: tv('turntable'),
    focus: tv('focus'),
    keyboardHint: tv('keyboardHint'),
  };

  // Quiet typographic labels above the name (no shouting badges).
  const kicker = [
    product.isLimited
      ? product.editionSize
        ? t('limitedOf', { n: product.editionSize })
        : t('limited')
      : t('collectible'),
    product.availability === 'preorder' ? t('preorder') : null,
    product.availability === 'made_to_order' ? t('madeToOrder') : null,
    product.isPlaceholder ? t('placeholder') : null,
  ].filter(Boolean);

  const specRows: { label: string; value: string; mono?: boolean }[] = [
    { label: t('scale'), value: scales.map((s) => `${String(s)} mm`).join(' · '), mono: true },
    { label: t('parts'), value: String(product.partCount), mono: true },
    { label: t('assembly'), value: product.assemblyRequired ? t('yes') : t('no') },
    ...(specs.layerHeightMicrons
      ? [{ label: t('layer'), value: `${String(specs.layerHeightMicrons)} µm`, mono: true }]
      : []),
    ...(specs.printer ? [{ label: t('printer'), value: specs.printer }] : []),
    ...(specs.resin ? [{ label: t('resin'), value: specs.resin }] : []),
    ...(specs.postProcessing?.length
      ? [{ label: t('postProcessing'), value: specs.postProcessing.join(' → ') }]
      : []),
  ];

  return (
    <div
      data-theme-id={css ? product.category.key : undefined}
      data-atmosphere={atm.preset}
      style={
        {
          '--atm-glow': atm.glow,
          '--atm-glow-alt': atm.glowAlt,
          '--atm-op-light': atm.glowOpacity.light,
          '--atm-op-dark': atm.glowOpacity.dark,
        } as CSSProperties
      }
      className="atm-page bg-bg text-ink -mx-4 px-4 pt-6 pb-16 md:-mx-8 md:px-8"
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
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <a href={hrefFor(locale, 'home')} className="hover:text-ink">
              {tn('home')}
            </a>
          </li>
          <li aria-hidden>/</li>
          <li>
            <a href={hrefFor(locale, 'category', product.category.slug)} className="hover:text-ink">
              {product.category.name}
            </a>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page" className="text-ink truncate">
            {product.name}
          </li>
        </ol>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] xl:gap-16">
        {/* Stage: the hero, sticky while the purchase column scrolls. */}
        <div className="grid content-start gap-3 lg:sticky lg:top-20 lg:self-start">
          {model ? (
            <ProductViewer
              src={model.url}
              lowSrc={model.lowUrl ?? null}
              posterUrl={poster?.url}
              posterAlt={poster?.alt ?? product.name}
              scalesMm={scales}
              labels={viewerLabels}
              atmosphere={atm}
            />
          ) : poster ? (
            <figure className="atm-stage border-line overflow-hidden rounded-lg border">
              {/* eslint-disable-next-line @next/next/no-img-element -- poster is the LCP element */}
              <img
                src={poster.url}
                alt={poster.alt}
                width={poster.width}
                height={poster.height}
                fetchPriority="high"
                className="aspect-[4/5] w-full object-cover lg:aspect-auto lg:h-[min(78vh,820px)]"
              />
            </figure>
          ) : (
            <div className="atm-stage border-line aspect-[4/5] rounded-lg border" />
          )}
          {gallery.length > 1 || (model && gallery.length > 0) ? (
            <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6">
              {gallery.map((m) => (
                <li key={m.id}>
                  <a href={m.url} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element -- small gallery thumbs */}
                    <img
                      src={m.url}
                      alt={m.alt}
                      loading="lazy"
                      className="bg-tile border-line hover:border-ink-muted aspect-square w-full rounded-md border object-cover transition-colors"
                    />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {model ? (
            <ArButtons
              glbUrl={model.url}
              usdzUrl={product.media.find((m) => m.kind === 'usdz')?.url}
              posterUrl={poster?.url}
              title={product.name}
            />
          ) : null}
        </div>

        <div className="grid content-start gap-8">
          <header className="grid gap-3">
            <p className="text-ink-muted text-sm">{kicker.join(' · ')}</p>
            <h1 className="font-display text-4xl leading-[1.05] font-medium tracking-tight md:text-5xl">
              {product.name}
            </h1>
            {product.series ? (
              <p className="text-ink-muted">{t('series', { name: product.series })}</p>
            ) : null}
            {product.rating ? (
              <RatingLine
                summary={product.rating}
                label={{
                  average: tr('averageOf', {
                    value: product.rating.average.toLocaleString(intlLocale),
                  }),
                  count: tr('count', { n: product.rating.count }),
                }}
              />
            ) : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <ElementalCategoryPill
                href={hrefFor(locale, 'category', product.category.slug)}
                effect={atm.pill}
              >
                {product.category.name}
              </ElementalCategoryPill>
            </div>
          </header>

          <div className="border-line grid gap-6 border-t pt-8">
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
                  lowest30dMinor: v.price?.lowest30d?.amountMinor ?? null,
                  available: v.available,
                }))}
                currency={product.priceFrom?.current.currency ?? 'PLN'}
                availability={product.availability}
                limitedCap={
                  product.isLimited ? Number(settings['drops.max_units_per_customer'] ?? 2) : null
                }
                labels={{
                  painted: t('painted'),
                  unpainted: t('unpainted'),
                  add: t('addToCart'),
                  scale: t('scale'),
                  finish: t('finish'),
                  lowest30d: t('lowest30d'),
                  regular: t('regular'),
                  taxNote,
                }}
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
          </div>

          <section aria-labelledby="specs-h" className="border-line grid gap-4 border-t pt-8">
            <h2 id="specs-h" className="text-ink-muted text-sm">
              {t('howMade')}
            </h2>
            <dl className="divide-line grid divide-y text-sm">
              {specRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5"
                >
                  <dt className="text-ink-muted">{row.label}</dt>
                  <dd className={row.mono ? 'tabular font-mono' : undefined}>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {description ? (
            <section aria-labelledby="desc-h" className="border-line grid gap-3 border-t pt-8">
              <h2 id="desc-h" className="text-ink-muted text-sm">
                {t('about')}
              </h2>
              <p className="max-w-prose leading-relaxed whitespace-pre-line">{description}</p>
            </section>
          ) : null}

          <p className="text-ink-muted text-xs leading-relaxed">{t('safety')}</p>
        </div>
      </div>

      <div className="mt-16">
        <ReviewsSection
          list={reviews}
          labels={{
            title: tr('title'),
            verification: tr('verification'),
            empty: tr('empty'),
            write: tr('write'),
            writeHref: `${hrefFor(locale, 'account')}#opinie`,
            average: reviews.summary
              ? tr('averageOf', { value: reviews.summary.average.toLocaleString(intlLocale) })
              : '',
            count: tr('count', { n: reviews.summary?.count ?? 0 }),
            verified: tr('verified'),
            reply: tr('reply'),
            stars: (n) => tr('stars', { n }),
            date: (iso) => dateFmt.format(new Date(iso)),
          }}
        />
      </div>
    </div>
  );
}
