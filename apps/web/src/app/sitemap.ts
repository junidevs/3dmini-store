import type { MetadataRoute } from 'next';
import { hrefFor } from '../i18n/routing';
import { api } from '../lib/api';

const SITE = process.env.APP_URL ?? 'http://localhost:3000';

/** Product and category URLs for both locales with hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [plCats, enCats, plProducts, enProducts] = await Promise.all([
    api.categories('pl'),
    api.categories('en'),
    api.products('pl', { limit: 100 }),
    api.products('en', { limit: 100 }),
  ]);
  const entry = (pl: string, en: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE}${pl}`,
    changeFrequency: 'daily',
    priority,
    alternates: { languages: { pl: `${SITE}${pl}`, en: `${SITE}${en}` } },
  });
  const byId = (list: { id: string; slug: string }[], id: string) =>
    list.find((x) => x.id === id)?.slug;
  return [
    entry(hrefFor('pl', 'home'), hrefFor('en', 'home'), 1),
    ...plCats.map((c) =>
      entry(
        hrefFor('pl', 'category', c.slug),
        hrefFor('en', 'category', byId(enCats, c.id) ?? c.slug),
        0.8,
      ),
    ),
    ...plProducts.items.map((p) =>
      entry(
        hrefFor('pl', 'product', p.slug),
        hrefFor('en', 'product', byId(enProducts.items, p.id) ?? p.slug),
        0.7,
      ),
    ),
    entry(hrefFor('pl', 'help'), hrefFor('en', 'help'), 0.3),
  ];
}
