import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <section className="grid gap-6 py-24">
      <h1 className="font-display text-5xl font-medium tracking-tight">{t('title')}</h1>
      <p>
        <a href="/" className="underline underline-offset-4">
          {t('back')}
        </a>
      </p>
    </section>
  );
}
