import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageTitle } from '../../../components/fields';
import { OrderLookup } from '../../../components/order-view';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('order');
  return { title: t('lookupTitle'), robots: { index: false } };
}

export default async function OrderLookupPage() {
  const t = await getTranslations('order');
  return (
    <div className="grid gap-8 py-8">
      <PageTitle>{t('lookupTitle')}</PageTitle>
      <p className="text-ink-muted max-w-md">{t('lookupText')}</p>
      <OrderLookup />
      <p className="text-ink-muted max-w-md text-sm">{t('withdrawHint')}</p>
    </div>
  );
}
