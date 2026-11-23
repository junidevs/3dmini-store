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
    '/checkout': { pl: '/kasa', en: '/checkout' },
    '/order': { pl: '/zamowienie', en: '/order' },
    '/order/[number]': { pl: '/zamowienie/[number]', en: '/order/[number]' },
    '/account': { pl: '/konto', en: '/account' },
    '/account/sign-in': { pl: '/konto/zaloguj', en: '/account/sign-in' },
    '/help': { pl: '/pomoc', en: '/help' },
    '/info/[slug]': { pl: '/info/[slug]', en: '/info/[slug]' },
    '/pay/[id]': { pl: '/platnosc/[id]', en: '/pay/[id]' },
  },
});

export type AppLocale = (typeof routing.locales)[number];

const SEGMENTS = {
  category: { pl: 'kategoria', en: 'category' },
  product: { pl: 'produkt', en: 'product' },
  checkout: { pl: 'kasa', en: 'checkout' },
  order: { pl: 'zamowienie', en: 'order' },
  account: { pl: 'konto', en: 'account' },
  help: { pl: 'pomoc', en: 'help' },
  info: { pl: 'info', en: 'info' },
  pay: { pl: 'platnosc', en: 'pay' },
} as const;

export type HrefKind = 'home' | keyof typeof SEGMENTS;

/** Builds a localized href for links rendered by server and client components. */
export function hrefFor(locale: AppLocale, kind: HrefKind, slug?: string): string {
  const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
  if (kind === 'home') return prefix || '/';
  const base = `${prefix}/${SEGMENTS[kind][locale]}`;
  return slug ? `${base}/${encodeURIComponent(slug)}` : base;
}
