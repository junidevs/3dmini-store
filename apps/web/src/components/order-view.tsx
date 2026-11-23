'use client';

import { Badge, Button } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type SubmitEvent, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { ApiError, api } from '../lib/client-api';
import { paymentHref } from './checkout-form';
import { OrderHelp } from './order-help';
import {
  Check,
  Field,
  Notice,
  PageTitle,
  Select,
  TextArea,
  formText,
  problemOf,
  useDate,
  useMoney,
} from './fields';

export interface OrderDto {
  id: string;
  number: string;
  email: string;
  status: string;
  createdAt: string;
  currency: string;
  totals: {
    subtotalMinor: number;
    discountMinor: number;
    shippingMinor: number;
    codFeeMinor: number;
    vatMinor: number;
    totalMinor: number;
  };
  couponCode: string | null;
  shipping: {
    method: { pl: string; en: string };
    pickupPoint: string | null;
    address: {
      name: string;
      line1: string;
      line2?: string;
      city: string;
      postalCode: string;
      countryCode: string;
    };
    etaFrom: string | null;
    etaTo: string | null;
  };
  billing: { company?: string; nip?: string } | null;
  paymentMethod: string;
  payment: { status: string; method: string } | null;
  lines: {
    id: string;
    name: string;
    sku: string;
    scaleMm: number;
    finish: string;
    quantity: number;
    totalMinor: number;
    status: string;
    editionNumber: number | null;
    events: { to: string; at: string }[];
    canWithdraw: boolean;
    canClaim: boolean;
  }[];
  shipments: {
    carrier: string;
    trackingNumber: string | null;
    status: string;
    shippedAt: string | null;
    deliveredAt: string | null;
  }[];
  withdrawals: { id: string; lineIds: string[]; statementAt: string; status: string }[];
  claims: {
    id: string;
    lineId: string;
    kind: string;
    status: string;
    resolution: string | null;
    createdAt: string;
  }[];
  withdrawUntil: string | null;
  can: { pay: boolean; cancel: boolean; invoice: boolean };
}

const PROGRESS = [
  'paid',
  'in_production',
  'quality_check',
  'packing',
  'shipped',
  'delivered',
] as const;

function emailKey(number: string) {
  return `order-email:${number}`;
}

function readEmail(number: string): string | null {
  try {
    return sessionStorage.getItem(emailKey(number));
  } catch {
    return null;
  }
}

/** Remembers the lookup email for this tab only (never in the URL: it is personal data). */
export function rememberLookupEmail(number: string, email: string) {
  try {
    sessionStorage.setItem(emailKey(number), email);
  } catch {
    /* storage unavailable: the page falls back to the session cookie */
  }
}

/**
 * Order page for guests (lookup token or number + email) and signed-in customers. Every action
 * the customer may need is here: pay again, cancel, invoice, the two-step withdrawal function
 * (Art. 11a CRD) and the photo claim flow.
 */
export function OrderView({
  number,
  token,
  placed,
}: {
  number: string;
  token: string | null;
  placed: boolean;
}) {
  const t = useTranslations('order');
  const te = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const money = useMoney();
  const date = useDate();
  const qc = useQueryClient();
  const [panel, setPanel] = useState<'withdraw' | 'claim' | null>(null);
  const [auth] = useState(() => {
    if (token) return `t=${encodeURIComponent(token)}`;
    const email = typeof window === 'undefined' ? null : readEmail(number);
    return email ? `email=${encodeURIComponent(email)}` : '';
  });
  const q = auth ? `?${auth}` : '';

  const order = useQuery({
    queryKey: ['order', number, auth],
    queryFn: () => api<OrderDto>(`/orders/${encodeURIComponent(number)}${q}`),
    retry: false,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['order', number] });

  const pay = useMutation({
    mutationFn: () =>
      api<{ id: string; url: string }>(`/orders/${number}/pay${q}`, { method: 'POST' }),
    onSuccess: (p) => {
      window.location.href = paymentHref(p.url, locale, number, token);
    },
  });
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${number}/cancel${q}`, { method: 'POST' }),
    onSuccess: () => void refresh(),
  });
  const reorder = useMutation({
    mutationFn: () =>
      api<{ added: number; skipped: string[] }>(
        `/orders/${number}/reorder${token ? `?t=${encodeURIComponent(token)}` : ''}`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cart'] });
    },
  });

  if (order.isLoading) return <p className="text-ink-muted py-24 text-center text-sm">…</p>;
  if (order.isError || !order.data) {
    const notFound = order.error instanceof ApiError && order.error.status === 404;
    return (
      <div className="grid max-w-lg gap-4 py-16">
        <PageTitle>{t('lookupTitle')}</PageTitle>
        <Notice tone="error">{notFound ? t('notFound') : te('generic')}</Notice>
        <a href={hrefFor(locale, 'order')} className="underline underline-offset-4">
          {t('find')}
        </a>
      </div>
    );
  }
  const o = order.data;
  const status = (s: string) => (t.has(`lines.${s}`) ? t(`lines.${s}`) : s);
  const anyWithdrawable = o.lines.some((l) => l.canWithdraw);
  const claimable = o.lines.filter((l) => l.canClaim);

  return (
    <div className="grid gap-12 py-8">
      {placed ? <Notice tone="success">{t('placedNotice', { email: o.email })}</Notice> : null}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <PageTitle eyebrow={`${t('placed')} ${date(o.createdAt, true)}`}>
          {t('title', { number: o.number })}
        </PageTitle>
        <div className="flex flex-wrap gap-2">
          {o.can.pay ? (
            <Button
              onClick={() => {
                pay.mutate();
              }}
              disabled={pay.isPending}
            >
              {t('payAgain')}
            </Button>
          ) : null}
          {o.can.invoice ? (
            <Button variant="secondary" asChild>
              <a href={`/api/orders/${o.number}/invoice${q}`} target="_blank" rel="noreferrer">
                {t('invoice')}
              </a>
            </Button>
          ) : null}
          {!o.can.pay ? (
            <Button
              variant="ghost"
              disabled={reorder.isPending}
              onClick={() => {
                reorder.mutate();
              }}
            >
              {t('reorder')}
            </Button>
          ) : null}
          {o.can.cancel ? (
            <Button
              variant="ghost"
              disabled={cancel.isPending}
              onClick={() => {
                if (window.confirm(t('cancelConfirm'))) cancel.mutate();
              }}
            >
              {t('cancel')}
            </Button>
          ) : null}
        </div>
      </div>
      {reorder.data ? (
        <Notice tone="success">
          {t('reordered', { count: reorder.data.added })}
          {reorder.data.skipped.length ? ` ${t('reorderSkipped')}` : ''}
        </Notice>
      ) : null}
      {pay.isError || cancel.isError ? (
        <Notice tone="error">{problemOf(pay.error ?? cancel.error, te('generic')).message}</Notice>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
        <section aria-labelledby="items-h" className="grid content-start gap-4">
          <h2 id="items-h" className="text-lg font-medium tracking-tight">
            {t('items')}
          </h2>
          <ul className="border-line divide-line divide-y rounded-lg border">
            {o.lines.map((l) => {
              const reached = new Set(l.events.map((e) => e.to));
              return (
                <li key={l.id} className="grid gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid gap-1">
                      <p className="font-medium">{l.name}</p>
                      <p className="text-ink-muted font-mono text-xs">
                        {l.sku} · {l.scaleMm} mm · ×{l.quantity}
                        {l.editionNumber ? ` · ${t('edition', { n: l.editionNumber })}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge tone={l.status === 'cancelled' ? 'outline' : 'neutral'}>
                        {status(l.status)}
                      </Badge>
                      <span className="tabular text-sm">{money(l.totalMinor, o.currency)}</span>
                    </div>
                  </div>
                  {l.status !== 'cancelled' &&
                  !l.status.startsWith('return') &&
                  l.status !== 'refunded' ? (
                    <ol className="grid grid-cols-6 gap-1" aria-label={t('progress')}>
                      {PROGRESS.map((p) => {
                        const done =
                          reached.has(p) || (p === 'paid' && reached.has('awaiting_cod'));
                        return (
                          <li key={p} className="grid gap-1.5">
                            <span className={`h-1 rounded-full ${done ? 'bg-ink' : 'bg-line'}`} />
                            <span
                              className={`text-[11px] ${done ? 'text-ink' : 'text-ink-muted'} hidden sm:block`}
                            >
                              {status(p)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <dl className="tabular ml-auto grid w-full max-w-sm grid-cols-[1fr_auto] gap-y-1.5 text-sm">
            <dt className="text-ink-muted">{t('subtotal')}</dt>
            <dd>{money(o.totals.subtotalMinor, o.currency)}</dd>
            {o.totals.discountMinor > 0 ? (
              <>
                <dt className="text-ink-muted">{t('discount')}</dt>
                <dd>−{money(o.totals.discountMinor, o.currency)}</dd>
              </>
            ) : null}
            <dt className="text-ink-muted">{t('delivery')}</dt>
            <dd>{money(o.totals.shippingMinor + o.totals.codFeeMinor, o.currency)}</dd>
            <dt className="font-medium">{t('total')}</dt>
            <dd className="font-medium">{money(o.totals.totalMinor, o.currency)}</dd>
            <dt className="text-ink-muted col-span-2 text-xs">
              {t('vat', { amount: money(o.totals.vatMinor, o.currency) })}
            </dt>
          </dl>
        </section>

        <aside className="grid content-start gap-6 text-sm">
          <div className="bg-surface grid gap-3 rounded-lg p-5">
            <h2 className="font-medium">{t('delivery')}</h2>
            <p>{o.shipping.method[locale]}</p>
            {o.shipping.pickupPoint ? (
              <p className="text-ink-muted">{o.shipping.pickupPoint}</p>
            ) : null}
            <p className="text-ink-muted">
              {o.shipping.address.name}
              <br />
              {o.shipping.address.line1}
              {o.shipping.address.line2 ? `, ${o.shipping.address.line2}` : ''}
              <br />
              {o.shipping.address.postalCode} {o.shipping.address.city},{' '}
              {o.shipping.address.countryCode}
            </p>
            {o.shipping.etaFrom && o.shipping.etaTo ? (
              <p>{t('eta', { from: date(o.shipping.etaFrom), to: date(o.shipping.etaTo) })}</p>
            ) : null}
            {o.shipments.map((s) =>
              s.trackingNumber ? (
                <p key={s.trackingNumber} className="font-mono text-xs">
                  {t('tracking', { carrier: s.carrier.toUpperCase(), number: s.trackingNumber })}
                </p>
              ) : null,
            )}
          </div>
          <div className="bg-surface grid gap-2 rounded-lg p-5">
            <h2 className="font-medium">{t('payment')}</h2>
            <p>
              {t(`methods.${o.paymentMethod}`)}
              {o.payment ? ` · ${t(`paymentStatus.${o.payment.status}`)}` : ''}
            </p>
            {o.billing?.company ? (
              <p className="text-ink-muted">
                {o.billing.company} · NIP {o.billing.nip}
              </p>
            ) : null}
          </div>
        </aside>
      </div>

      <section aria-labelledby="help-h" className="border-line grid gap-5 border-t pt-10">
        <div className="grid gap-1">
          <h2 id="help-h" className="text-lg font-medium tracking-tight">
            {t('help')}
          </h2>
          <p className="text-ink-muted text-sm">{t('helpText')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={panel === 'withdraw' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setPanel(panel === 'withdraw' ? null : 'withdraw');
            }}
          >
            {t('withdrawButton')}
          </Button>
          <Button
            variant={panel === 'claim' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setPanel(panel === 'claim' ? null : 'claim');
            }}
          >
            {t('claim')}
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={`${hrefFor(locale, 'help')}?order=${encodeURIComponent(o.number)}#kontakt`}>
              {t('contact')}
            </a>
          </Button>
        </div>
        {o.withdrawals.length > 0 ? <Notice tone="success">{t('withdrawDone')}</Notice> : null}
        {panel === 'withdraw' ? (
          anyWithdrawable ? (
            <WithdrawPanel order={o} q={q} onDone={() => void refresh()} />
          ) : (
            <Notice>{t('withdrawNone')}</Notice>
          )
        ) : null}
        {panel === 'claim' ? (
          claimable.length ? (
            <ClaimPanel order={o} q={q} onDone={() => void refresh()} />
          ) : (
            <Notice>{t('claimNone')}</Notice>
          )
        ) : null}
        <OrderHelp
          order={o}
          onAction={(a) => {
            if (a === 'withdraw' || a === 'claim') setPanel(a);
            if (a === 'cancel' && window.confirm(t('cancelConfirm'))) cancel.mutate();
          }}
          invoiceHref={`/api/orders/${o.number}/invoice${q}`}
        />
        {o.claims.length ? (
          <ul className="text-ink-muted grid gap-1 text-sm">
            {o.claims.map((c) => (
              <li key={c.id}>
                {t(`claimKinds.${c.kind}`)} · {date(c.createdAt)} · {t(`claimStatus.${c.status}`)}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

/** Two steps by law: "Withdraw from the contract here" opens this, then "Confirm withdrawal". */
function WithdrawPanel({ order, q, onDone }: { order: OrderDto; q: string; onDone: () => void }) {
  const t = useTranslations('order');
  const te = useTranslations('errors');
  const date = useDate();
  const [key] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState(false);
  const m = useMutation({
    mutationFn: (body: unknown) =>
      api(`/orders/${order.number}/withdrawals${q}`, { method: 'POST', body, idempotencyKey: key }),
    onSuccess: () => {
      setDone(true);
      onDone();
    },
  });
  if (done) return <Notice tone="success">{t('withdrawDone')}</Notice>;
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    m.mutate({
      lineIds: f.getAll('line').map(String),
      name: formText(f, 'name'),
      email: formText(f, 'email'),
      reason: formText(f, 'reason') || undefined,
    });
  };
  return (
    <form onSubmit={onSubmit} className="border-line grid max-w-2xl gap-4 rounded-lg border p-6">
      <h3 className="font-medium">{t('withdrawTitle')}</h3>
      <p className="text-ink-muted text-sm">{t('withdrawText')}</p>
      {order.withdrawUntil ? (
        <p className="text-sm">{t('withdrawUntil', { date: date(order.withdrawUntil) })}</p>
      ) : null}
      <fieldset className="grid gap-2">
        {order.lines
          .filter((l) => l.canWithdraw)
          .map((l) => (
            <Check
              key={l.id}
              name="line"
              value={l.id}
              defaultChecked
              label={`${l.name} · ${l.scaleMm} mm · ×${l.quantity}`}
            />
          ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('fullName')}
          name="name"
          required
          defaultValue={order.shipping.address.name}
        />
        <Field label="E-mail" name="email" type="email" required defaultValue={order.email} />
      </div>
      <TextArea label={t('reason')} name="reason" maxLength={1000} />
      {m.isError ? <Notice tone="error">{problemOf(m.error, te('generic')).message}</Notice> : null}
      <Button type="submit" disabled={m.isPending} className="justify-self-start">
        {t('withdrawConfirm')}
      </Button>
    </form>
  );
}

function ClaimPanel({ order, q, onDone }: { order: OrderDto; q: string; onDone: () => void }) {
  const t = useTranslations('order');
  const te = useTranslations('errors');
  const lines = order.lines.filter((l) => l.canClaim);
  const [lineId, setLineId] = useState(lines[0]?.id ?? '');
  const [key] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState(false);
  const code = useQuery({
    queryKey: ['claim-code', order.number, lineId],
    queryFn: () => api<{ code: string }>(`/orders/${order.number}/claim-code/${lineId}${q}`),
    enabled: Boolean(lineId),
  });
  const m = useMutation({
    mutationFn: async ({ body, files }: { body: unknown; files: File[] }) => {
      const claim = await api<{ id: string }>(`/orders/${order.number}/claims${q}`, {
        method: 'POST',
        body,
        idempotencyKey: key,
      });
      for (const file of files.slice(0, 6)) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(`/api/orders/${order.number}/claims/${claim.id}/photos${q}`, {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
        });
        if (!res.ok)
          throw new ApiError(
            res.status,
            ((await res.json().catch(() => ({}))) as { detail?: string }).detail,
          );
      }
    },
    onSuccess: () => {
      setDone(true);
      onDone();
    },
  });
  if (done) return <Notice tone="success">{t('claimDone')}</Notice>;
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    m.mutate({
      body: {
        lineId,
        kind: formText(f, 'kind'),
        description: formText(f, 'description'),
        verificationCode: formText(f, 'code').toUpperCase(),
      },
      files: f.getAll('photos').filter((x): x is File => x instanceof File && x.size > 0),
    });
  };
  return (
    <form onSubmit={onSubmit} className="border-line grid max-w-2xl gap-4 rounded-lg border p-6">
      <Select
        label={t('items')}
        value={lineId}
        onChange={(e) => {
          setLineId(e.target.value);
        }}
        name="line"
      >
        {lines.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name} · {l.scaleMm} mm
          </option>
        ))}
      </Select>
      <div className="bg-surface grid gap-2 rounded-md p-4 text-sm">
        <p>{t('claimCode')}</p>
        <p className="font-mono text-3xl tracking-[0.3em]">{code.data?.code ?? '······'}</p>
      </div>
      <Select label={t('claimKind')} name="kind" defaultValue="transit_damage">
        {(['transit_damage', 'missing_part', 'print_defect', 'other'] as const).map((k) => (
          <option key={k} value={k}>
            {t(`claimKinds.${k}`)}
          </option>
        ))}
      </Select>
      <TextArea
        label={t('claimDescription')}
        name="description"
        required
        minLength={10}
        maxLength={2000}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('claimCodeInput')}
          name="code"
          required
          maxLength={6}
          autoComplete="off"
          className="font-mono"
        />
        <Field
          label={t('claimPhotos')}
          name="photos"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          multiple
          className="pt-2"
        />
      </div>
      {m.isError ? <Notice tone="error">{problemOf(m.error, te('generic')).message}</Notice> : null}
      <Button type="submit" disabled={m.isPending} className="justify-self-start">
        {t('claimSend')}
      </Button>
    </form>
  );
}

/** Guest lookup by order number + e-mail (same answer for both mistakes: no enumeration). */
export function OrderLookup() {
  const t = useTranslations('order');
  const te = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const m = useMutation({
    mutationFn: (body: { number: string; email: string }) =>
      api<OrderDto>('/orders/lookup', { method: 'POST', body }).then(() => body),
    onSuccess: ({ number, email }) => {
      rememberLookupEmail(number, email);
      window.location.href = hrefFor(locale, 'order', number);
    },
  });
  return (
    <form
      className="grid max-w-md gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        m.mutate({ number: formText(f, 'number').toUpperCase(), email: formText(f, 'email') });
      }}
    >
      <Field
        label={t('number')}
        name="number"
        required
        placeholder="3DM-2026-000001"
        autoComplete="off"
      />
      <Field label="E-mail" name="email" type="email" required autoComplete="email" />
      {m.isError ? (
        <Notice tone="error">
          {m.error instanceof ApiError && m.error.status === 404 ? t('notFound') : te('generic')}
        </Notice>
      ) : null}
      <Button type="submit" disabled={m.isPending} className="justify-self-start">
        {t('find')}
      </Button>
    </form>
  );
}
