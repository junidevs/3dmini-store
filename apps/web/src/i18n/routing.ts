import { defineRouting } from 'next-intl/routing';

/** ADR-0021: Polish without prefix, English under /en, localized pathnames. */
export const routing = defineRouting({
  locales: ['pl', 'en'],
  defaultLocale: 'pl',
  localePrefix: 'as-needed',
  localeDetection: false,
  pathnames: {
    '/': '/',
    '/category/[slug]': { pl: '/kategoria/[slug]', en: '/category/[slug]' },
    '/product/[slug]': { pl: '/produkt/[slug]', en: '/product/[slug]' },
  },
});

export type AppLocale = (typeof routing.locales)[number];

/** Builds a localized href for links rendered by server components. */
export function hrefFor(
  locale: AppLocale,
  kind: 'home' | 'category' | 'product',
  slug?: string,
): string {
  const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
  if (kind === 'home') return prefix || '/';
  const segment =
    kind === 'category'
      ? locale === 'pl'
        ? 'kategoria'
        : 'category'
      : locale === 'pl'
        ? 'produkt'
        : 'product';
  return `${prefix}/${segment}/${encodeURIComponent(slug ?? '')}`;
}
