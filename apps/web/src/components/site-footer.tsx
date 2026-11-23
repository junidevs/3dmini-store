import { getTranslations } from 'next-intl/server';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { CookieSettingsButton } from './consent';

export async function SiteFooter({ locale }: { locale: AppLocale }) {
  const t = await getTranslations('footer');
  const links: [string, string][] = [
    [hrefFor(locale, 'help'), t('help')],
    [`${hrefFor(locale, 'help')}#kontakt`, t('contact')],
    [hrefFor(locale, 'order'), t('lookup')],
    [hrefFor(locale, 'info', 'terms'), t('terms')],
    [hrefFor(locale, 'info', 'privacy'), t('privacy')],
    [hrefFor(locale, 'info', 'shipping'), t('shipping')],
    [hrefFor(locale, 'info', 'accessibility'), t('accessibility')],
    [hrefFor(locale, 'info', 'imprint'), t('imprint')],
    // Withdrawal function must be reachable from every page (Art. 11a CRD).
    [`${hrefFor(locale, 'order')}#withdraw`, t('withdrawal')],
  ];
  return (
    <footer className="border-line mt-24 border-t">
      <div className="mx-auto grid w-full max-w-[1440px] gap-6 px-4 py-12 text-sm md:grid-cols-[1fr_auto] md:px-8">
        <p className="text-ink-muted max-w-md">{t('demo')}</p>
        <nav aria-label="Footer">
          <ul className="text-ink-muted flex flex-wrap gap-x-6 gap-y-2">
            {links.map(([href, label]) => (
              <li key={label}>
                <a href={href} className="hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
            <li>
              <CookieSettingsButton label={t('cookies')} />
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
