import { getTranslations } from 'next-intl/server';

export async function SiteFooter({ locale }: { locale: string }) {
  const t = await getTranslations('footer');
  return (
    <footer className="border-line mt-24 border-t">
      <div className="text-ink-muted mx-auto flex w-full max-w-[1440px] flex-col gap-2 px-4 py-10 text-sm md:flex-row md:justify-between md:px-8">
        <p>{t('demo')}</p>
        <p lang={locale}>{t('terms')}</p>
      </div>
    </footer>
  );
}
