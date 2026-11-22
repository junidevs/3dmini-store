import { PageBlocks } from '../../components/page-blocks';
import type { AppLocale } from '../../i18n/routing';
import { api } from '../../lib/api';

export default async function HomePage({ params }: { params: Promise<{ locale: AppLocale }> }) {
  const { locale } = await params;
  const page = await api.page(locale, 'home');
  return <PageBlocks blocks={page.blocks} locale={locale} />;
}
