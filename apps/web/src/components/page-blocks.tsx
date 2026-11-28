import type { Block, ProductDetailDto } from '@3dmini/contracts';
import { BlockRenderer } from '@3dmini/blocks';
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/api';
import { ProductGrid } from './product-grid';
import { ProductViewer } from './product-viewer';

/** Request timestamp for countdown hydration (kept out of the component body: render purity). */
function requestTime(): number {
  return Date.now();
}

async function productOrNull(locale: AppLocale, key: string): Promise<ProductDetailDto | null> {
  if (!key) return null;
  return api.product(locale, key).catch(() => null);
}

export async function PageBlocks({ blocks, locale }: { blocks: Block[]; locale: AppLocale }) {
  await connection();
  const [tv, tp] = await Promise.all([getTranslations('viewer'), getTranslations('product')]);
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
    <BlockRenderer
      blocks={blocks}
      ctx={{
        locale,
        now: requestTime(),
        renderProductGrid: async (block) => {
          const { items } = await api.products(locale, {
            category: block.query.categorySlug,
            limit: block.query.limit,
            sort: block.query.sort,
          });
          return <ProductGrid products={items} locale={locale} />;
        },
        renderProduct3d: async (block) => {
          const product = await productOrNull(locale, block.productSlug);
          const model = product?.media.find((m) => m.kind === 'glb');
          if (!product || !model) return null;
          const poster = product.media.find((m) => m.kind === 'poster');
          return (
            <div className="grid gap-3">
              <ProductViewer
                src={model.url}
                lowSrc={model.lowUrl ?? null}
                posterUrl={poster?.url}
                posterAlt={poster?.alt ?? product.name}
                scalesMm={[...new Set(product.variants.map((v) => v.scaleMm))].sort(
                  (a, b) => a - b,
                )}
                labels={viewerLabels}
              />
              <a
                href={hrefFor(locale, 'product', product.slug)}
                className="text-sm underline underline-offset-4"
              >
                {product.name}
              </a>
            </div>
          );
        },
        renderCraftSpecs: async (block) => {
          const product = await productOrNull(locale, block.productSlug);
          if (!product) return null;
          const s = product.craftSpecs;
          return (
            <div className="border-line bg-surface grid gap-4 rounded-lg border p-6 md:grid-cols-4">
              <p className="text-lg font-medium md:col-span-4">
                {tp('howMade')} · {product.name}
              </p>
              {s.printer ? (
                <p className="grid text-sm">
                  <span className="text-ink-muted text-xs">{tp('printer')}</span>
                  {s.printer}
                </p>
              ) : null}
              {s.resin ? (
                <p className="grid text-sm">
                  <span className="text-ink-muted text-xs">{tp('resin')}</span>
                  {s.resin}
                </p>
              ) : null}
              {s.layerHeightMicrons ? (
                <p className="grid text-sm">
                  <span className="text-ink-muted text-xs">{tp('layer')}</span>
                  <span className="font-mono">{s.layerHeightMicrons} µm</span>
                </p>
              ) : null}
              {s.postProcessing?.length ? (
                <p className="grid text-sm">
                  <span className="text-ink-muted text-xs">{tp('postProcessing')}</span>
                  {s.postProcessing.join(', ')}
                </p>
              ) : null}
            </div>
          );
        },
      }}
    />
  );
}
