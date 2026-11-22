import type { ProductListItemDto } from '@3dmini/contracts';
import { ProductCard } from '@3dmini/ui';
import { getTranslations } from 'next-intl/server';
import { type AppLocale, hrefFor } from '../i18n/routing';

export async function ProductGrid({
  products,
  locale,
}: {
  products: ProductListItemDto[];
  locale: AppLocale;
}) {
  const t = await getTranslations('product');
  const labels = {
    from: t('from'),
    lowest30d: t('lowest30d'),
    regular: t('regular'),
    limited: t('limited'),
    preorder: t('preorder'),
    madeToOrder: t('madeToOrder'),
    placeholder: t('placeholder'),
  };
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p, i) => (
        <ProductCard
          key={p.id}
          product={p}
          href={hrefFor(locale, 'product', p.slug)}
          locale={locale === 'pl' ? 'pl-PL' : 'en-IE'}
          labels={labels}
          priority={i < 2}
        />
      ))}
    </div>
  );
}
