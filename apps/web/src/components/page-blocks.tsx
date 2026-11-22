import type { Block } from '@3dmini/contracts';
import { BlockRenderer } from '@3dmini/blocks';
import { connection } from 'next/server';
import type { AppLocale } from '../i18n/routing';
import { api } from '../lib/api';
import { ProductGrid } from './product-grid';

/** Request timestamp for countdown hydration (kept out of the component body: render purity). */
function requestTime(): number {
  return Date.now();
}

export async function PageBlocks({ blocks, locale }: { blocks: Block[]; locale: AppLocale }) {
  await connection();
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
          });
          return <ProductGrid products={items} locale={locale} />;
        },
      }}
    />
  );
}
