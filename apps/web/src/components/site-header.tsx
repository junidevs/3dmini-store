import { type ColorMode, ModeToggle } from '@3dmini/ui';
import { getTranslations } from 'next-intl/server';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/api';

const COUNTRY_NAMES: Record<string, Record<string, string>> = {
  pl: { PL: 'Polska' },
  en: { PL: 'Poland' },
};

/**
 * Header with categories, language switch and the delivery-country selector (ADR-0002).
 * With one enabled market the selector is a static label; it becomes a Radix menu once a
 * second country is enabled in admin.
 */
export async function SiteHeader({ locale, mode }: { locale: AppLocale; mode: ColorMode }) {
  const [t, categories, settings, markets] = await Promise.all([
    getTranslations('nav'),
    api.categories(locale),
    api.publicSettings(),
    api.markets(),
  ]);
  const brand = typeof settings['brand.name'] === 'string' ? settings['brand.name'] : '3dmini';
  const market = markets[0];
  return (
    <header className="border-line border-b">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-8">
        <a
          href={hrefFor(locale, 'home')}
          className="font-display text-xl font-semibold tracking-tight"
        >
          {brand}
        </a>
        <nav
          aria-label={t('categories')}
          className="order-3 w-full overflow-x-auto md:order-none md:w-auto"
        >
          <ul className="flex gap-6 text-sm font-semibold tracking-[0.08em] uppercase">
            {categories.map((c) => (
              <li key={c.id}>
                <a
                  href={hrefFor(locale, 'category', c.slug)}
                  className="hover:text-highlight whitespace-nowrap"
                >
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-4 text-sm">
          {market ? (
            <span
              aria-label={t('country')}
              title={t('country')}
              className="tabular rounded-pill border-line border px-3 py-1"
            >
              {COUNTRY_NAMES[locale]?.[market.countryCode] ?? market.countryCode} ·{' '}
              {market.currency}
            </span>
          ) : null}
          <a
            href={t('languageHref')}
            hrefLang={locale === 'pl' ? 'en' : 'pl'}
            className="underline-offset-4 hover:underline"
          >
            {t('language')}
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
        </div>
      </div>
    </header>
  );
}
