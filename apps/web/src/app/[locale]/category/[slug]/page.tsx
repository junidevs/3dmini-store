import { themeCss } from '@3dmini/ui';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { PageBlocks } from '../../../../components/page-blocks';
import type { AppLocale } from '../../../../i18n/routing';
import { ApiNotFound, api } from '../../../../lib/api';

type Params = Promise<{ locale: AppLocale; slug: string }>;

async function load(locale: AppLocale, slug: string) {
  try {
    const category = await api.category(locale, slug);
    const page = await api.page(locale, `category:${category.key}`);
    return { category, page };
  } catch (error) {
    if (error instanceof ApiNotFound) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const { category } = await load(locale, slug);
  return { title: category.name, description: category.description ?? undefined };
}

export default async function CategoryPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  const { category, page } = await load(locale, slug);
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const css = category.theme ? themeCss(category.key, category.theme) : null;
  return (
    <div
      data-theme-id={css ? category.key : undefined}
      className="bg-bg text-ink -mx-4 rounded-lg px-4 md:-mx-8 md:px-8"
    >
      {css ? <style nonce={nonce}>{css}</style> : null}
      <PageBlocks blocks={page.blocks} locale={locale} />
    </div>
  );
}
