import { type ColorMode, ModeToggle } from '@3dmini/ui';
import { getTranslations } from 'next-intl/server';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/api';
import { CartButton } from './cart';
import { SearchDialog } from './search';

const COUNTRY_NAMES: Record<string, Record<string, string>> = {
  pl: { PL: 'Polska', DE: 'Niemcy', CZ: 'Czechy' },
  en: { PL: 'Poland', DE: 'Germany', CZ: 'Czechia' },
};

/**
 * ElevenLabs-style header: brand, categories, search, delivery country (drives the currency,
 * ADR-0002), language, mode, account and cart. With one enabled market the country is a label.
 */
export async function SiteHeader({ locale, mode }: { locale: AppLocale; mode: ColorMode }) {
  const [t, categories, settings, markets] = await Promise.all([
    getTranslations('nav'),
    api.categories(locale),
    api.publicSettings(),
    api.markets(),
  ]);
  const brand =
    typeof settings['brand.name'] === 'string' ? settings['brand.name'] : '3dmini-store';
  const market = markets[0];
  const maintenance = settings['maintenance.message'] as { pl?: string; en?: string } | undefined;
  const banner = maintenance?.[locale];
  return (
    <header className="bg-bg/80 border-line sticky top-0 z-20 border-b backdrop-blur-md">
      {banner ? (
        <p className="bg-accent text-accent-ink px-4 py-2 text-center text-xs">{banner}</p>
      ) : null}
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5 md:px-8">
        <div className="flex items-center gap-8">
          <a href={hrefFor(locale, 'home')} className="text-[17px] font-semibold tracking-tight">
            {brand}
          </a>
          <nav aria-label={t('categories')} className="hidden lg:block">
            <ul className="text-ink-muted flex gap-6 text-sm">
              {categories.map((c) => (
                <li key={c.id}>
                  <a
                    href={hrefFor(locale, 'category', c.slug)}
                    className="hover:text-ink whitespace-nowrap transition-colors"
                  >
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <SearchDialog />
          {market ? (
            <span
              aria-label={t('country')}
              title={t('country')}
              className="tabular text-ink-muted hidden px-2 sm:inline"
            >
              {COUNTRY_NAMES[locale]?.[market.countryCode] ?? market.countryCode} ·{' '}
              {market.currency}
            </span>
          ) : null}
          <a
            href={t('languageHref')}
            hrefLang={locale === 'pl' ? 'en' : 'pl'}
            className="text-ink-muted hover:text-ink px-2"
          >
            {locale === 'pl' ? 'EN' : 'PL'}
          </a>
          <ModeToggle
            initial={mode}
            labels={{
              toggle: t('mode'),
              system: t('modeSystem'),
              light: t('modeLight'),
              dark: t('modeDark'),
            }}
          />
          <a
            href={hrefFor(locale, 'account')}
            className="text-ink-muted hover:text-ink inline-flex h-10 min-w-10 items-center justify-center px-2"
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="sm:hidden"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            <span className="max-sm:sr-only">{t('account')}</span>
          </a>
          <CartButton />
        </div>
        <nav
          aria-label={t('categories')}
          className="-mx-4 w-[calc(100%+2rem)] [scrollbar-width:none] overflow-x-auto px-4 lg:hidden"
        >
          <ul className="text-ink-muted flex gap-5 py-1 text-sm">
            {categories.map((c) => (
              <li key={c.id}>
                <a href={hrefFor(locale, 'category', c.slug)} className="whitespace-nowrap">
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
