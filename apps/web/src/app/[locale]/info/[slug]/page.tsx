import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageBlocks } from '../../../../components/page-blocks';
import type { AppLocale } from '../../../../i18n/routing';
import { api } from '../../../../lib/api';

type Params = Promise<{ locale: AppLocale; slug: string }>;

async function load(locale: AppLocale, slug: string) {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) notFound();
  const page = await api.page(locale, `legal:${slug}`).catch(() => null);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await load(locale, slug);
  const first = page.blocks[0];
  return {
    title: first && 'title' in first && typeof first.title === 'string' ? first.title : slug,
  };
}

/** Legal and info pages (terms, privacy, withdrawal, shipping, imprint) from the CMS. */
export default async function InfoPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  const page = await load(locale, slug);
  return (
    <article className="mx-auto w-full max-w-3xl py-8">
      <PageBlocks blocks={page.blocks} locale={locale} />
    </article>
  );
}
