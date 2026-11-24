'use client';

import { Badge, Button } from '@3dmini/ui';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/client-api';
import { type ErrorTranslator, describeError, flashNext } from '../lib/notify';
import { useClientValue } from '../lib/use-client';
import { AccountReviews } from './account-reviews';
import { Check, Field, Notice, PageTitle, formText, useDate, useMoney } from './fields';

interface Account {
  customer: { id: string; email: string; name: string | null; marketingConsent: boolean } | null;
  orders?: {
    number: string;
    status: string;
    totalMinor: number;
    currency: string;
    createdAt: string;
  }[];
  sessions?: { id: string; createdAt: string; lastSeenAt: string; userAgent: string | null }[];
}

interface SavedAddress {
  id: string;
  label: string;
  isDefault: boolean;
  address: { name: string; line1: string; city: string; postalCode: string; countryCode: string };
  company: { company: string; nip: string } | null;
}

interface Passkey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface WishItem {
  productId: string;
  slug: string;
  name: string;
  availability: string;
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

function useWebAuthn(): boolean {
  return useClientValue(() => browserSupportsWebAuthn(), false);
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="text-lg font-medium tracking-tight">
      {children}
    </h2>
  );
}

/** Sign in with a passkey (discoverable credential, no e-mail needed). */
function PasskeySignIn() {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const supported = useWebAuthn();
  const signIn = useMutation({
    mutationFn: async () => {
      const { challengeId, options } = await api<{ challengeId: string; options: never }>(
        '/auth/passkey/options',
        { method: 'POST' },
      );
      const response = await startAuthentication({ optionsJSON: options });
      return api('/auth/passkey', { method: 'POST', body: { challengeId, response } });
    },
    onSuccess: () => {
      flashNext(tn('signedIn'));
      window.location.href = hrefFor(locale, 'account');
    },
  });
  if (!supported) return null;
  return (
    <div className="grid gap-3">
      <div className="text-ink-muted flex items-center gap-3 text-xs">
        <span className="bg-line h-px flex-1" />
        {t('or')}
        <span className="bg-line h-px flex-1" />
      </div>
      <Button
        variant="secondary"
        onClick={() => {
          signIn.mutate();
        }}
        disabled={signIn.isPending}
      >
        {t('passkeySignIn')}
      </Button>
    </div>
  );
}

function Passkeys() {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const date = useDate();
  const qc = useQueryClient();
  const supported = useWebAuthn();
  const list = useQuery({
    queryKey: ['passkeys'],
    queryFn: () => api<Passkey[]>('/account/passkeys'),
  });
  const add = useMutation({
    mutationFn: async () => {
      const { challengeId, options } = await api<{ challengeId: string; options: never }>(
        '/account/passkeys/options',
        { method: 'POST' },
      );
      const response = await startRegistration({ optionsJSON: options });
      return api('/account/passkeys', {
        method: 'POST',
        body: { challengeId, response, name: device(navigator.userAgent) },
      });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['passkeys'] }),
    meta: { success: tn('passkeyAdded') },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/account/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['passkeys'] }),
    meta: { success: tn('passkeyRemoved') },
  });
  return (
    <section aria-labelledby="passkeys-h" className="grid gap-4">
      <SectionTitle id="passkeys-h">{t('passkeys')}</SectionTitle>
      <p className="text-ink-muted text-sm">{t('passkeysText')}</p>
      {list.data?.length ? (
        <ul className="border-line divide-line divide-y rounded-lg border text-sm">
          {list.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="grid">
                <span>{p.name || t('passkey')}</span>
                <span className="text-ink-muted text-xs">
                  {t('addedOn')} {date(p.createdAt)}
                  {p.lastUsedAt ? ` · ${t('lastUsed')} ${date(p.lastUsedAt, true)}` : ''}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  remove.mutate(p.id);
                }}
                disabled={remove.isPending}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {supported ? (
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              add.mutate();
            }}
            disabled={add.isPending}
          >
            {t('addPasskey')}
          </Button>
        </div>
      ) : (
        <p className="text-ink-muted text-xs">{t('passkeyUnsupported')}</p>
      )}
    </section>
  );
}

function Addresses() {
  const t = useTranslations('account');
  const tc = useTranslations('checkout');
  const te = useTranslations('errors') as unknown as ErrorTranslator;
  const tn = useTranslations('notify');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);
  const list = useQuery({
    queryKey: ['addresses'],
    queryFn: () => api<SavedAddress[]>('/account/addresses'),
  });
  const save = useMutation({
    mutationFn: (f: FormData) => {
      const company = formText(f, 'company');
      const body = {
        label: formText(f, 'label'),
        isDefault: f.get('isDefault') === 'on',
        address: {
          name: formText(f, 'name'),
          line1: formText(f, 'line1'),
          city: formText(f, 'city'),
          postalCode: formText(f, 'postalCode'),
          countryCode: formText(f, 'countryCode').toUpperCase() || 'PL',
        },
        company: company ? { company, nip: formText(f, 'nip').replace(/\D/g, '') } : null,
      };
      return editing && editing !== 'new'
        ? api(`/account/addresses/${editing.id}`, { method: 'PUT', body })
        : api('/account/addresses', { method: 'POST', body });
    },
    onSuccess: () => {
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['addresses'] });
    },
    meta: { success: tn('addressSaved') },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/account/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['addresses'] }),
    meta: { success: tn('addressRemoved') },
  });
  const current = editing && editing !== 'new' ? editing : null;
  // The toast carries the headline; field messages stay next to the inputs.
  const problem = save.isError ? describeError(save.error, te) : null;
  return (
    <section aria-labelledby="addresses-h" className="grid gap-4">
      <SectionTitle id="addresses-h">{t('addresses')}</SectionTitle>
      {list.data?.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.data.map((a) => (
            <li key={a.id} className="border-line grid gap-1 rounded-lg border p-4 text-sm">
              <span className="flex items-center gap-2 font-medium">
                {a.label || a.address.name}
                {a.isDefault ? <Badge>{t('default')}</Badge> : null}
              </span>
              <span className="text-ink-muted">
                {a.address.name}, {a.address.line1}, {a.address.postalCode} {a.address.city},{' '}
                {a.address.countryCode}
              </span>
              {a.company ? (
                <span className="text-ink-muted">
                  {a.company.company} · NIP {a.company.nip}
                </span>
              ) : null}
              <span className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(a);
                  }}
                >
                  {t('edit')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    remove.mutate(a.id);
                  }}
                >
                  {t('remove')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted text-sm">{t('noAddresses')}</p>
      )}
      {editing ? (
        <form
          key={current?.id ?? 'new'}
          className="border-line grid gap-3 rounded-lg border p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(new FormData(e.currentTarget));
          }}
        >
          <Field label={t('label')} name="label" defaultValue={current?.label ?? ''} />
          <Field
            label={tc('name')}
            name="name"
            required
            autoComplete="name"
            defaultValue={current?.address.name ?? ''}
          />
          <Field
            label={tc('line1')}
            name="line1"
            required
            autoComplete="address-line1"
            defaultValue={current?.address.line1 ?? ''}
          />
          <Field
            label={tc('postal')}
            name="postalCode"
            required
            autoComplete="postal-code"
            defaultValue={current?.address.postalCode ?? ''}
            error={problem?.fields['address.postalCode']}
          />
          <Field
            label={tc('city')}
            name="city"
            required
            autoComplete="address-level2"
            defaultValue={current?.address.city ?? ''}
          />
          <Field
            label={t('country')}
            name="countryCode"
            maxLength={2}
            required
            defaultValue={current?.address.countryCode ?? 'PL'}
          />
          <Field
            label={tc('company')}
            name="company"
            defaultValue={current?.company?.company ?? ''}
          />
          <Field
            label="NIP"
            name="nip"
            inputMode="numeric"
            defaultValue={current?.company?.nip ?? ''}
            error={problem?.fields['company.nip']}
          />
          <div className="sm:col-span-2">
            <Check
              name="isDefault"
              defaultChecked={current?.isDefault ?? false}
              label={t('makeDefault')}
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={save.isPending}>
              {t('save')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditing(null);
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setEditing('new');
            }}
          >
            {t('addAddress')}
          </Button>
        </div>
      )}
    </section>
  );
}

function Wishlist() {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['wishlist', locale],
    queryFn: () => api<WishItem[]>(`/account/wishlist?locale=${locale}`),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/account/wishlist/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['wishlist'] });
      void qc.invalidateQueries({ queryKey: ['wishlist-ids'] });
    },
    meta: { success: tn('wishlistRemoved') },
  });
  return (
    <section aria-labelledby="wishlist-h" className="grid gap-4">
      <SectionTitle id="wishlist-h">{t('wishlist')}</SectionTitle>
      {list.data?.length ? (
        <ul className="border-line divide-line divide-y rounded-lg border text-sm">
          {list.data.map((w) => (
            <li key={w.productId} className="flex items-center justify-between gap-3 px-5 py-3">
              <a
                href={hrefFor(locale, 'product', w.slug)}
                className="underline-offset-4 hover:underline"
              >
                {w.name}
              </a>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  remove.mutate(w.productId);
                }}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted text-sm">{t('noWishlist')}</p>
      )}
    </section>
  );
}

function Privacy({ customer }: { customer: NonNullable<Account['customer']> }) {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const profile = useMutation({
    mutationFn: (f: FormData) =>
      api('/account/profile', {
        method: 'PUT',
        body: { name: formText(f, 'name') || null, marketingConsent: f.get('marketing') === 'on' },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['account'] });
    },
    meta: { success: tn('profileSaved') },
  });
  const del = useMutation({
    mutationFn: () => api('/account/delete', { method: 'POST', body: { confirm: 'DELETE' } }),
    onSuccess: () => {
      flashNext(tn('accountDeleted'));
      window.location.href = hrefFor(locale, 'home');
    },
  });
  return (
    <section aria-labelledby="privacy-h" className="grid gap-4">
      <SectionTitle id="privacy-h">{t('privacy')}</SectionTitle>
      <form
        className="grid max-w-md gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          profile.mutate(new FormData(e.currentTarget));
        }}
      >
        <Field
          label={t('name')}
          name="name"
          defaultValue={customer.name ?? ''}
          autoComplete="name"
        />
        <Check name="marketing" defaultChecked={customer.marketingConsent} label={t('marketing')} />
        <div>
          <Button type="submit" size="sm" disabled={profile.isPending}>
            {t('save')}
          </Button>
        </div>
      </form>
      <div className="border-line grid gap-3 rounded-lg border p-5 text-sm">
        <p className="text-ink-muted">{t('gdprText')}</p>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/account/export"
            className="border-line rounded-pill inline-flex h-9 items-center border px-4"
            download
          >
            {t('export')}
          </a>
          {confirming ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                className="border-danger text-danger"
                onClick={() => {
                  del.mutate();
                }}
                disabled={del.isPending}
              >
                {t('deleteConfirm')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setConfirming(false);
                }}
              >
                {t('cancel')}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t('delete')}
            </Button>
          )}
        </div>
        {confirming ? <p className="text-danger text-xs">{t('deleteWarning')}</p> : null}
      </div>
    </section>
  );
}

/** Passwordless account: orders, wishlist, addresses, passkeys, devices, privacy (GDPR). */
export function AccountView() {
  const t = useTranslations('account');
  const to = useTranslations('order');
  const tn = useTranslations('notify');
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
    meta: { success: tn('linkSent') },
  });
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['account'] }),
    meta: { success: tn('loggedOut') },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/account/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['account'] }),
    meta: { success: tn('sessionRevoked') },
  });

  if (account.isLoading)
    return (
      <div className="mx-auto grid w-full max-w-md gap-4 py-16" aria-busy="true">
        <div className="bg-tile h-9 w-40 animate-pulse rounded-md" />
        <div className="bg-tile h-24 animate-pulse rounded-lg" />
      </div>
    );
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
            <Field
              label="E-mail"
              name="email"
              type="email"
              required
              autoComplete="email webauthn"
            />
            <Button type="submit" disabled={request.isPending}>
              {t('send')}
            </Button>
          </form>
        )}
        <PasskeySignIn />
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
        <SectionTitle id="orders-h">{t('orders')}</SectionTitle>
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
      <AccountReviews customerName={data.customer.name} />
      <Wishlist />
      <Addresses />
      <Passkeys />
      <section aria-labelledby="sessions-h" className="grid gap-4">
        <SectionTitle id="sessions-h">{t('sessions')}</SectionTitle>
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
      <Privacy customer={data.customer} />
    </div>
  );
}

/**
 * Landing page of the e-mail link. Signing in needs one click: mail scanners that prefetch
 * links must not consume the single-use token.
 */
export function SignInConfirm({ token }: { token: string | null }) {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const verify = useMutation({
    mutationFn: () => api('/auth/magic-link/verify', { method: 'POST', body: { token } }),
    onSuccess: () => {
      flashNext(tn('signedIn'));
      window.location.href = hrefFor(locale, 'account');
    },
    meta: { errorToast: false },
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
