import { notFound } from 'next/navigation';
import { parseColorMode, MODE_COOKIE } from '@3dmini/ui';
import { Big_Shoulders, Geist, Geist_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import { hasLocale } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { AbstractIntlMessages } from 'next-intl';
import { ConsentBanner } from '../../components/consent';
import { Providers } from '../../components/providers';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { routing } from '../../i18n/routing';
import '../globals.css';

// next/font downloads OFL fonts at build time and serves them from our origin (no runtime
// request to Google). latin-ext covers Polish glyphs. Geist follows the ElevenLabs-style
// direction chosen by the owner (ADR-0024); Big Shoulders is the Forge drop theme display face.
const geist = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist', display: 'swap' });
const geistMono = Geist_Mono({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-geist-mono',
  display: 'swap',
  preload: false,
});
const shoulders = Big_Shoulders({
  subsets: ['latin', 'latin-ext'],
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
    robots: { index: false, follow: false }, // demo content: no indexing until launch (S11)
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
  const [t, cookieStore, allMessages] = await Promise.all([
    getTranslations('nav'),
    cookies(),
    getMessages(),
  ]);
  // Only the namespaces used by client islands are shipped to the browser.
  const clientMessages: AbstractIntlMessages = Object.fromEntries(
    ['nav', 'cart', 'checkout', 'order', 'account', 'help', 'consent', 'errors', 'pay'].map((k) => [
      k,
      allMessages[k],
    ]),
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
        <a
          href="#main"
          className="focus:rounded-pill focus:bg-accent focus:text-accent-ink sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2"
        >
          {t('skip')}
        </a>
        <Providers locale={locale} messages={clientMessages}>
          <SiteHeader locale={locale} mode={mode} />
          <main id="main" className="mx-auto w-full max-w-[1440px] px-4 md:px-8">
            {children}
          </main>
          <SiteFooter locale={locale} />
          <ConsentBanner initial={consent === 'all' || consent === 'necessary' ? consent : null} />
        </Providers>
      </body>
    </html>
  );
}
