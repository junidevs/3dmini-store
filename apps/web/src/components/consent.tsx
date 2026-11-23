'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/**
 * Consent manager (MASTER_PROMPT <seo_and_analytics>: consent first). Stores the choice in a
 * first-party cookie; GA4 / PostHog load only when it is "all" (Consent Mode v2 default denied).
 * Locally no analytics keys are configured, so nothing is loaded either way.
 */
export function ConsentBanner({ initial }: { initial: string | null }) {
  const t = useTranslations('consent');
  const [choice, setChoice] = useState(initial);
  useEffect(() => {
    const reopen = () => {
      setChoice(null);
    };
    window.addEventListener('consent-open', reopen);
    return () => {
      window.removeEventListener('consent-open', reopen);
    };
  }, []);
  if (choice) return null;
  const decide = (value: 'all' | 'necessary') => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `consent=${value}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax${secure}`;
    setChoice(value);
    window.dispatchEvent(new Event('consent-change'));
    // Withdrawing consent stops analytics immediately: reload drops loaded scripts.
    if (value === 'necessary' && window.gtag) window.location.reload();
  };
  return (
    <div
      role="region"
      aria-label="Cookies"
      className="bg-surface border-line shadow-pop fixed right-4 bottom-4 left-4 z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-lg border p-4 text-sm md:left-auto"
    >
      <p className="text-ink-muted min-w-60 flex-1">{t('text')}</p>
      <button
        type="button"
        className="border-line rounded-pill h-9 border px-4"
        onClick={() => {
          decide('necessary');
        }}
      >
        {t('reject')}
      </button>
      <button
        type="button"
        className="bg-accent text-accent-ink rounded-pill h-9 px-4"
        onClick={() => {
          decide('all');
        }}
      >
        {t('accept')}
      </button>
    </div>
  );
}

/** Footer link that reopens the consent choice (withdrawing consent must be as easy as giving it). */
export function CookieSettingsButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="hover:text-ink text-left underline-offset-4 hover:underline"
      onClick={() => {
        window.dispatchEvent(new Event('consent-open'));
      }}
    >
      {label}
    </button>
  );
}
