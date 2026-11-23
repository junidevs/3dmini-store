'use client';

import { Button, toast } from '@3dmini/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { type AppLocale, hrefFor } from '../../i18n/routing';

/**
 * Route error boundary: a server component threw (API down, timeout, unexpected data). The
 * header and footer stay; the customer gets a translated message, a retry and a way home.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  useEffect(() => {
    toast.error(t('pageTitle'), { id: `route-error-${error.digest ?? 'x'}` });
  }, [error.digest, t]);
  return (
    <section className="grid max-w-xl gap-6 py-24" role="alert">
      <h1 className="font-display text-4xl font-medium tracking-tight">{t('pageTitle')}</h1>
      <p className="text-ink-muted">{t('pageText')}</p>
      {error.digest ? (
        <p className="text-ink-muted font-mono text-xs">ref: {error.digest}</p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => {
            reset();
          }}
        >
          {t('retry')}
        </Button>
        <a
          href={hrefFor(locale, 'home')}
          className="border-line rounded-pill inline-flex h-11 items-center border px-5 text-sm"
        >
          {t('home')}
        </a>
      </div>
    </section>
  );
}
