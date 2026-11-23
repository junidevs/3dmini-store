'use client';

import { Badge, Button } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/client-api';
import { Field, Notice, PageTitle, formText, problemOf, useDate, useMoney } from './fields';

interface Account {
  customer: { id: string; email: string; name: string | null } | null;
  orders?: {
    number: string;
    status: string;
    totalMinor: number;
    currency: string;
    createdAt: string;
  }[];
  sessions?: { id: string; createdAt: string; lastSeenAt: string; userAgent: string | null }[];
}

function device(ua: string | null): string {
  if (!ua) return '—';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  return [browser, os].filter(Boolean).join(' · ');
}

/** Passwordless account (magic link): orders history and active sessions with revoke. */
export function AccountView() {
  const t = useTranslations('account');
  const to = useTranslations('order');
  const te = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const money = useMoney();
  const date = useDate();
  const qc = useQueryClient();
  const account = useQuery({ queryKey: ['account'], queryFn: () => api<Account>('/account') });
  const [sent, setSent] = useState(false);
  const request = useMutation({
    mutationFn: (email: string) =>
      api('/auth/magic-link', { method: 'POST', body: { email, locale } }),
    onSuccess: () => {
      setSent(true);
    },
  });
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['account'] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/account/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['account'] }),
  });

  if (account.isLoading) return <p className="text-ink-muted py-24 text-center text-sm">…</p>;
  const data = account.data;
  if (!data?.customer) {
    return (
      <div className="mx-auto grid w-full max-w-md gap-6 py-16">
        <PageTitle>{t('signInTitle')}</PageTitle>
        <p className="text-ink-muted">{t('signInText')}</p>
        {sent ? (
          <Notice tone="success">{t('sent')}</Notice>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              request.mutate(formText(new FormData(e.currentTarget), 'email'));
            }}
          >
            <Field label="E-mail" name="email" type="email" required autoComplete="email" />
            {request.isError ? (
              <Notice tone="error">{problemOf(request.error, te('generic')).message}</Notice>
            ) : null}
            <Button type="submit" disabled={request.isPending}>
              {t('send')}
            </Button>
          </form>
        )}
        <p className="text-ink-muted text-sm">
          {t('guestHint')}{' '}
          <a href={hrefFor(locale, 'order')} className="underline underline-offset-4">
            {to('lookupTitle')}
          </a>
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-12 py-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={data.customer.email}>{t('title')}</PageTitle>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            logout.mutate();
          }}
          disabled={logout.isPending}
        >
          {t('logout')}
        </Button>
      </div>
      <section aria-labelledby="orders-h" className="grid gap-4">
        <h2 id="orders-h" className="text-lg font-medium tracking-tight">
          {t('orders')}
        </h2>
        {data.orders?.length ? (
          <ul className="border-line divide-line divide-y rounded-lg border">
            {data.orders.map((o) => (
              <li key={o.number}>
                <a
                  href={hrefFor(locale, 'order', o.number)}
                  className="hover:bg-surface flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors"
                >
                  <span className="grid">
                    <span className="font-mono text-sm">{o.number}</span>
                    <span className="text-ink-muted text-xs">{date(o.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-4">
                    <Badge>
                      {to.has(`orderStatus.${o.status}`) ? to(`orderStatus.${o.status}`) : o.status}
                    </Badge>
                    <span className="tabular text-sm">{money(o.totalMinor, o.currency)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted text-sm">{t('noOrders')}</p>
        )}
      </section>
      <section aria-labelledby="sessions-h" className="grid gap-4">
        <h2 id="sessions-h" className="text-lg font-medium tracking-tight">
          {t('sessions')}
        </h2>
        <ul className="border-line divide-line divide-y rounded-lg border text-sm">
          {data.sessions?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="grid">
                <span>{device(s.userAgent)}</span>
                <span className="text-ink-muted text-xs">{date(s.lastSeenAt, true)}</span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  revoke.mutate(s.id);
                }}
                disabled={revoke.isPending}
              >
                {t('revoke')}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * Landing page of the e-mail link. Signing in needs one click: mail scanners that prefetch
 * links must not consume the single-use token.
 */
export function SignInConfirm({ token }: { token: string | null }) {
  const t = useTranslations('account');
  const locale = useLocale() as AppLocale;
  const verify = useMutation({
    mutationFn: () => api('/auth/magic-link/verify', { method: 'POST', body: { token } }),
    onSuccess: () => {
      window.location.href = hrefFor(locale, 'account');
    },
  });
  return (
    <div className="mx-auto grid w-full max-w-md gap-6 py-16 text-center">
      <PageTitle>{t('signInTitle')}</PageTitle>
      {!token || verify.isError ? (
        <>
          <Notice tone="error">{t('invalid')}</Notice>
          <a href={hrefFor(locale, 'account')} className="underline underline-offset-4">
            {t('send')}
          </a>
        </>
      ) : (
        <Button
          size="lg"
          onClick={() => {
            verify.mutate();
          }}
          disabled={verify.isPending}
        >
          {t('confirm')}
        </Button>
      )}
    </div>
  );
}
