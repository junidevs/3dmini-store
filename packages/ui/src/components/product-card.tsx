import type { ProductListItemDto } from '@3dmini/contracts';
import { Badge } from './badge.js';
import { PriceTag } from './price-tag.js';

export interface ProductCardLabels {
  from: string;
  lowest30d: string;
  regular: string;
  limited: string;
  preorder: string;
  madeToOrder: string;
  placeholder: string;
}

export interface ProductCardProps {
  product: ProductListItemDto;
  href: string;
  locale: string;
  labels: ProductCardLabels;
  priority?: boolean;
}

/** Product on a tonal tile matching the page; small-caps label; name + price under the tile. */
export function ProductCard({ product, href, locale, labels, priority = false }: ProductCardProps) {
  const badge = product.isLimited
    ? labels.limited
    : product.availability === 'preorder'
      ? labels.preorder
      : product.availability === 'made_to_order'
        ? labels.madeToOrder
        : null;
  return (
    <article className="group relative flex flex-col gap-3">
      <div className="bg-tile relative aspect-[4/5] overflow-hidden rounded-lg">
        {product.poster ? (
          // eslint-disable-next-line @next/next/no-img-element -- placeholder SVG from our origin; next/image arrives with R2 media in S1/S2
          <img
            src={product.poster.url}
            alt={product.poster.alt}
            width={product.poster.width}
            height={product.poster.height}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            className="ease-out-soft h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : null}
        <div className="absolute top-3 left-3 flex gap-2">
          {badge ? <Badge tone="highlight">{badge}</Badge> : null}
          {product.isPlaceholder ? <Badge tone="outline">{labels.placeholder}</Badge> : null}
        </div>
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <h3 className="text-base font-semibold">
          <a href={href} className="after:absolute after:inset-0">
            {product.name}
          </a>
        </h3>
        {product.priceFrom ? (
          <PriceTag
            locale={locale}
            current={product.priceFrom.current}
            compareAt={product.priceFrom.compareAt}
            lowest30d={product.priceFrom.lowest30d}
            prefix={labels.from}
            labels={{ lowest30d: labels.lowest30d, regular: labels.regular }}
            className="items-center"
          />
        ) : null}
      </div>
    </article>
  );
}
