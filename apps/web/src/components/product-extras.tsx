'use client';

import { Button } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/client-api';
import { useClientValue, useNow } from '../lib/use-client';
import { Notice } from './fields';
import { track } from './analytics';

/** Heart toggle; guests are sent to sign in (wishlist lives in the account). */
export function WishlistButton({ productId }: { productId: string }) {
  const t = useTranslations('product');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const qc = useQueryClient();
  const ids = useQuery({
    queryKey: ['wishlist-ids'],
    queryFn: () => api<{ signedIn: boolean; ids: string[] }>('/account/wishlist/ids'),
    staleTime: 60_000,
  });
  const saved = ids.data?.ids.includes(productId) ?? false;
  const toggle = useMutation({
    mutationFn: () => api(`/account/wishlist/${productId}`, { method: saved ? 'DELETE' : 'PUT' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['wishlist-ids'] }),
    meta: { success: saved ? tn('wishlistRemoved') : tn('wishlistAdded') },
  });
  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={() => {
        if (ids.data && !ids.data.signedIn) {
          window.location.href = hrefFor(locale, 'account');
          return;
        }
        toggle.mutate();
      }}
      disabled={toggle.isPending}
      className="border-line hover:bg-tile rounded-pill inline-flex h-10 items-center gap-2 border px-4 text-sm"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-4"
        fill={saved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
      </svg>
      {saved ? t('wishlisted') : t('wishlist')}
    </button>
  );
}

/** Back-in-stock / drop waitlist sign-up (one e-mail, no newsletter). */
export function StockAlertForm({
  productId,
  variantId,
  kind,
}: {
  productId: string;
  variantId?: string | undefined;
  kind: 'back_in_stock' | 'drop';
}) {
  const t = useTranslations('product');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const [position, setPosition] = useState<number | null>(null);
  const subscribe = useMutation({
    mutationFn: (email: string) =>
      api<{ position: number }>('/stock-alerts', {
        method: 'POST',
        body: { email, productId, variantId, kind, locale },
      }),
    onSuccess: (r) => {
      setPosition(r.position);
    },
    meta: { success: tn('alertJoined') },
  });
  if (position !== null)
    return (
      <Notice tone="success">
        {kind === 'drop' ? t('waitlistJoined', { position }) : t('alertJoined')}
      </Notice>
    );
  return (
    <form
      className="border-line grid gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const email = new FormData(e.currentTarget).get('email');
        if (typeof email === 'string') subscribe.mutate(email);
      }}
    >
      <p className="text-sm font-medium">
        {kind === 'drop' ? t('waitlistTitle') : t('alertTitle')}
      </p>
      <p className="text-ink-muted text-xs">{t('alertText')}</p>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`alert-${productId}`}>
          E-mail
        </label>
        <input
          id={`alert-${productId}`}
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="E-mail"
          className="border-line bg-surface focus-visible:outline-focus h-10 min-w-0 flex-1 rounded-md border px-3 text-sm"
        />
        <Button type="submit" size="sm" disabled={subscribe.isPending}>
          {kind === 'drop' ? t('waitlistJoin') : t('alertJoin')}
        </Button>
      </div>
    </form>
  );
}

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(s / 86_400),
    h: Math.floor((s % 86_400) / 3600),
    m: Math.floor((s % 3600) / 60),
    s: s % 60,
  };
}

/** Drop countdown (server time is the source of truth: the API refuses carts before dropAt). */
export function DropCountdown({ at }: { at: string }) {
  const t = useTranslations('product');
  const target = new Date(at).getTime();
  const now = useNow();
  useEffect(() => {
    if (now !== null && now >= target) window.location.reload();
  }, [now, target]);
  const p = parts(now === null ? 0 : target - now);
  const cell = (v: number, label: string) => (
    <span className="grid justify-items-center">
      <span className="font-mono text-3xl tabular-nums">{String(v).padStart(2, '0')}</span>
      <span className="text-ink-muted text-xs">{label}</span>
    </span>
  );
  return (
    <div
      className="bg-surface border-line grid gap-3 rounded-lg border p-5"
      role="timer"
      aria-live="off"
    >
      <p className="text-sm font-medium">{t('dropOpens')}</p>
      <div className="flex gap-6" aria-hidden={now === null}>
        {cell(p.d, t('days'))}
        {cell(p.h, t('hours'))}
        {cell(p.m, t('minutes'))}
        {cell(p.s, t('seconds'))}
      </div>
      <p className="text-ink-muted text-xs">
        {new Date(at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}
      </p>
    </div>
  );
}

/**
 * AR without extra libraries (MASTER_PROMPT <three_d_experience>): iOS Quick Look with USDZ
 * (rel="ar"), Android Scene Viewer intent with the GLB; true size uses resizable=false.
 */
export function ArButtons({
  glbUrl,
  usdzUrl,
  posterUrl,
  title,
}: {
  glbUrl: string;
  usdzUrl?: string | undefined;
  posterUrl?: string | undefined;
  title: string;
}) {
  const t = useTranslations('viewer');
  const platform = useClientValue<'ios' | 'android' | null>(() => {
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
      return document.createElement('a').relList.supports('ar') ? 'ios' : null;
    return /Android/.test(ua) ? 'android' : null;
  }, null);
  if (platform === null) return null;
  const abs = (u: string) => new URL(u, window.location.origin).toString();
  if (platform === 'ios') {
    if (!usdzUrl) return null;
    return (
      <a
        rel="ar"
        href={abs(usdzUrl)}
        onClick={() => {
          track('ar_preview', { platform: 'ios' });
        }}
        className="border-line rounded-pill inline-flex h-10 items-center gap-2 border px-4 text-sm"
      >
        {/* Quick Look requires an <img> as the first child of rel="ar" links. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- required by Quick Look */}
        <img src={posterUrl ?? ''} alt="" width={20} height={25} className="rounded-xs" />
        {t('arView')}
      </a>
    );
  }
  const intent = (resizable: boolean) =>
    `intent://arvr.google.com/scene-viewer/1.2?file=${encodeURIComponent(abs(glbUrl))}&mode=ar_preferred&title=${encodeURIComponent(title)}${resizable ? '' : '&resizable=false'}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(window.location.href)};end;`;
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={intent(false)}
        onClick={() => {
          track('ar_preview', { platform: 'android', size: 'true' });
        }}
        className="border-line rounded-pill inline-flex h-10 items-center border px-4 text-sm"
      >
        {t('arTrueSize')}
      </a>
      <a
        href={intent(true)}
        onClick={() => {
          track('ar_preview', { platform: 'android', size: 'display' });
        }}
        className="border-line rounded-pill inline-flex h-10 items-center border px-4 text-sm"
      >
        {t('arDisplay')}
      </a>
    </div>
  );
}
