import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ContactForm } from '../../../components/contact-form';
import { PageTitle } from '../../../components/fields';
import { PageBlocks } from '../../../components/page-blocks';
import { type AppLocale, hrefFor } from '../../../i18n/routing';
import { api } from '../../../lib/api';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('help');
  return { title: t('title') };
}

export default async function HelpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale }, sp, t, to] = await Promise.all([
    params,
    searchParams,
    getTranslations('help'),
    getTranslations('order'),
  ]);
  const faq = await api.page(locale, 'help:faq').catch(() => null);
  const order =
    typeof sp.order === 'string' && /^3DM-\d{4}-\d{1,9}$/.test(sp.order) ? sp.order : null;
  const shortcuts: [string, string, string][] = [
    [hrefFor(locale, 'order'), to('lookupTitle'), t('shortcutOrder')],
    [hrefFor(locale, 'order'), to('withdrawButton'), t('shortcutWithdraw')],
    [hrefFor(locale, 'order'), to('claim'), t('shortcutClaim')],
  ];
  return (
    <div className="grid gap-16 py-8">
      <PageTitle>{t('title')}</PageTitle>
      <ul className="grid gap-3 md:grid-cols-3">
        {shortcuts.map(([href, title, text]) => (
          <li key={title}>
            <a
              href={href}
              className="border-line hover:border-ink grid h-full gap-2 rounded-lg border p-6 transition-colors"
            >
              <span className="font-medium">{title}</span>
              <span className="text-ink-muted text-sm">{text}</span>
            </a>
          </li>
        ))}
      </ul>
      {faq ? <PageBlocks blocks={faq.blocks} locale={locale} /> : null}
      <section id="kontakt" aria-labelledby="kontakt-h" className="grid scroll-mt-24 gap-6">
        <h2 id="kontakt-h" className="text-2xl font-medium tracking-tight">
          {t('contactTitle')}
        </h2>
        <ContactForm orderNumber={order} />
      </section>
    </div>
  );
}
