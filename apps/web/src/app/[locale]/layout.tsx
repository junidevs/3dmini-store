import { notFound } from 'next/navigation';
import { parseColorMode, MODE_COOKIE, Toaster } from '@3dmini/ui';
import localFont from 'next/font/local';
import { cookies, headers } from 'next/headers';
import { hasLocale } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { AbstractIntlMessages } from 'next-intl';
import { Analytics } from '../../components/analytics';
import { ConsentBanner } from '../../components/consent';
import { Providers } from '../../components/providers';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { routing } from '../../i18n/routing';
import '../globals.css';

// Self-hosted OFL fonts committed in src/fonts (licenses next to the files): no build-time or
// runtime request to a font CDN. Geist + Geist Mono variable fonts include the Polish glyphs
// (verified with fontTools); Big Shoulders (Forge drop theme display face) ships latin + latin-ext
// subset files; a glyph missing in one face falls back to the next face or to Geist.
const geist = localFont({
  src: '../../fonts/Geist-Variable.woff2',
  weight: '100 900',
  variable: '--font-geist',
  display: 'swap',
});
const geistMono = localFont({
  src: '../../fonts/GeistMono-Variable.woff2',
  weight: '100 900',
  variable: '--font-geist-mono',
  display: 'swap',
  preload: false,
});
const shoulders = localFont({
  src: [
    { path: '../../fonts/big-shoulders-latin-ext-wght-normal.woff2', weight: '100 900' },
    { path: '../../fonts/big-shoulders-latin-wght-normal.woff2', weight: '100 900' },
  ],
  variable: '--font-big-shoulders',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    title: { default: t('title'), template: `%s | ${t('title')}` },
    description: t('description'),
    // Demo content is never indexed; production sets SITE_INDEXABLE=true at launch (S11).
    robots:
      process.env.SITE_INDEXABLE === 'true'
        ? { index: true, follow: true }
        : { index: false, follow: false },
    alternates: { languages: { pl: '/', en: '/en' } },
    // Search Console / Bing ownership tokens (public values, set at launch).
    ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.BING_SITE_VERIFICATION
      ? {
          verification: {
            ...(process.env.GOOGLE_SITE_VERIFICATION
              ? { google: process.env.GOOGLE_SITE_VERIFICATION }
              : {}),
            ...(process.env.BING_SITE_VERIFICATION
              ? { other: { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } }
              : {}),
          },
        }
      : {}),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const [t, te, cookieStore, allMessages, nonce] = await Promise.all([
    getTranslations('nav'),
    getTranslations('errors'),
    cookies(),
    getMessages(),
    headers().then((h) => h.get('x-nonce') ?? undefined),
  ]);
  const site = process.env.APP_URL ?? 'http://localhost:3000';
  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: process.env.BRAND_NAME ?? '3dmini-store',
    url: site,
  };
  // Only the namespaces used by client islands are shipped to the browser.
  const clientMessages: AbstractIntlMessages = Object.fromEntries(
    [
      'nav',
      'cart',
      'checkout',
      'order',
      'account',
      'help',
      'consent',
      'errors',
      'notify',
      'pay',
      'product',
      'viewer',
    ].map((k) => [k, allMessages[k]]),
  );
  const consent = cookieStore.get('consent')?.value ?? null;
  // Explicit light/dark choice is rendered on the server (no flash); 'system' follows the OS.
  const mode = parseColorMode(cookieStore.get(MODE_COOKIE)?.value);
  return (
    <html
      lang={locale}
      data-mode={mode === 'system' ? undefined : mode}
      className={`${geist.variable} ${geistMono.variable} ${shoulders.variable}`}
    >
      <body className="min-h-dvh">
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organization).replace(/</g, '\\u003c'),
          }}
        />
        <a
          href="#main"
          className="focus:rounded-pill focus:bg-accent focus:text-accent-ink sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2"
        >
          {t('skip')}
        </a>
        <Providers locale={locale} messages={clientMessages} nonce={nonce}>
          <SiteHeader locale={locale} mode={mode} />
          <main id="main" className="mx-auto w-full max-w-[1440px] px-4 md:px-8">
            {children}
          </main>
          <SiteFooter locale={locale} />
          {/* Top centre: the cart drawer (right) and consent banner (bottom) stay uncovered. */}
          <Toaster label={te('notifications')} position="top-center" />
          <ConsentBanner initial={consent === 'all' || consent === 'necessary' ? consent : null} />
          <Analytics
            gtmId={process.env.GTM_CONTAINER_ID}
            ga4Id={process.env.GA4_MEASUREMENT_ID}
            posthogKey={process.env.POSTHOG_KEY}
            posthogHost={process.env.POSTHOG_HOST}
            nonce={nonce}
          />
        </Providers>
      </body>
    </html>
  );
}
