import { notFound } from 'next/navigation';
import { Big_Shoulders, Fraunces, JetBrains_Mono, Manrope } from 'next/font/google';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { routing } from '../../i18n/routing';
import '../globals.css';

// next/font downloads OFL fonts at build time and serves them from our origin (no runtime
// request to Google). latin-ext covers Polish glyphs (docs/design/DESIGN.md).
const fraunces = Fraunces({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-fraunces',
  display: 'swap',
  preload: false,
});
const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-manrope',
  display: 'swap',
});
const mono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jetbrains',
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
  const t = await getTranslations('nav');
  return (
    <html
      lang={locale}
      className={`${fraunces.variable} ${manrope.variable} ${mono.variable} ${shoulders.variable}`}
    >
      <body className="min-h-dvh">
        <a
          href="#main"
          className="focus:rounded-pill focus:bg-accent focus:text-accent-ink sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2"
        >
          {t('skip')}
        </a>
        <SiteHeader locale={locale} />
        <main id="main" className="mx-auto w-full max-w-[1440px] px-4 md:px-8">
          {children}
        </main>
        <SiteFooter locale={locale} />
      </body>
    </html>
  );
}
