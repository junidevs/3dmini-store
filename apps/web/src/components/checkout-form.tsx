'use client';

import { nipSchema } from '@3dmini/contracts';
import { Button, toast } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type SubmitEvent, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { type Cart, api } from '../lib/client-api';
import { type ErrorTranslator, describeError, flashNext } from '../lib/notify';
import { readAttribution, track } from './analytics';
import { useCart } from './cart';
import {
  Check,
  Field,
  Notice,
  OptionCard,
  PageTitle,
  Section,
  Select,
  useDate,
  useMoney,
} from './fields';

interface CheckoutOptions {
  currency: string;
  countryCode: string;
  checkoutEnabled: boolean;
  shipping: {
    id: string;
    carrier: string;
    label: { pl: string; en: string };
    pickupPoint: boolean;
    priceMinor: number;
    codAllowed: boolean;
    eta: { from: string; to: string; dispatch: string };
  }[];
  pickupPoints: { id: string; carrier: string; name: string; address: string; city: string }[];
  payment: { card: boolean; blik: boolean; p24: boolean; cod: boolean; codFeeMinor: number };
}

interface CheckoutResult {
  orderId: string;
  number: string;
  lookupToken: string;
  payment: { id: string; url: string } | null;
}

type PaymentMethod = 'card' | 'blik' | 'p24' | 'cod';

/** The api returns the Polish path; keep the buyer in their language. */
export function localizePay(url: string, locale: AppLocale): string {
  return url.replace(/^\/platnosc\//, `${hrefFor(locale, 'pay')}/`);
}

/**
 * Where to send the buyer for a payment: Stripe hosted Checkout URLs (absolute) are used as
 * they are; the local simulator page gets the order number and lookup token appended.
 */
export function paymentHref(
  url: string,
  locale: AppLocale,
  number: string,
  token: string | null,
): string {
  if (/^https?:\/\//.test(url)) return url;
  const tail = `&n=${encodeURIComponent(number)}${token ? `&t=${encodeURIComponent(token)}` : ''}`;
  return `${localizePay(url, locale)}${tail}`;
}

/**
 * Single-page checkout. Country and currency come from the header choice (ADR-0002 /
 * decision 10) and are only confirmed here. All amounts shown are computed by the API; the
 * browser never sends a price (Semgrep no-client-price-fields).
 */
export function CheckoutForm() {
  const t = useTranslations('checkout');
  const tc = useTranslations('cart');
  const te = useTranslations('errors') as unknown as ErrorTranslator;
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const money = useMoney();
  const date = useDate();
  const qc = useQueryClient();
  const { data: cart, isLoading } = useCart();
  const options = useQuery({
    queryKey: ['checkout-options'],
    queryFn: () => api<CheckoutOptions>('/checkout/options'),
  });

  const [shipping, setShipping] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('card');
  const [pickup, setPickup] = useState('');
  const [wantInvoice, setWantInvoice] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const methods = options.data?.shipping ?? [];
  const method = methods.find((m) => m.id === shipping) ?? methods[0];
  const cod = payment === 'cod';
  const summary = useQuery({
    queryKey: ['checkout-summary', method?.id, cod, cart?.lines.length, cart?.pricing.totalMinor],
    queryFn: () =>
      api<Cart>(`/checkout/summary?shipping=${method?.id ?? ''}&cod=${cod ? '1' : '0'}`),
    enabled: Boolean(method),
  });

  const submit = useMutation({
    mutationFn: (body: unknown) =>
      api<CheckoutResult>('/checkout', { method: 'POST', body, idempotencyKey }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['cart'] });
      track('purchase', { method: payment, value: summary.data?.pricing.totalMinor ?? 0 });
      if (r.payment) toast.info(tn('paymentRedirect'));
      else flashNext(tn('orderPlaced'));
      window.location.href = r.payment
        ? paymentHref(r.payment.url, locale, r.number, r.lookupToken)
        : `${hrefFor(locale, 'order', r.number)}?t=${encodeURIComponent(r.lookupToken)}&placed=1`;
    },
    onError: (e) => {
      setFieldErrors(describeError(e, te).fields);
    },
  });

  if (isLoading || options.isLoading) {
    return <p className="text-ink-muted py-24 text-center text-sm">…</p>;
  }
  if (!cart || cart.lines.length === 0) {
    return (
      <div className="grid justify-items-center gap-4 py-24 text-center">
        <PageTitle>{t('title')}</PageTitle>
        <p className="text-ink-muted">{t('empty')}</p>
        <a href={hrefFor(locale, 'home')} className="underline underline-offset-4">
          {tc('continue')}
        </a>
      </div>
    );
  }
  const opts = options.data;
  const view = summary.data ?? cart;
  const currency = view.currency;

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => {
      const v = f.get(k);
      return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    };
    const errors: Record<string, string> = {};
    const nip = s('nip')?.replace(/[\s-]/g, '');
    if (wantInvoice && !nipSchema.safeParse(nip).success) errors['invoice.nip'] = t('nipInvalid');
    if (method?.pickupPoint && !pickup) errors.pickupPointId = t('choosePickup');
    setFieldErrors(errors);
    const count = Object.keys(errors).length;
    if (count) {
      toast.error(te('codes.validation'), { description: te('fields', { count }) });
      return;
    }
    submit.mutate({
      email: s('email'),
      phone: s('phone'),
      address: {
        name: s('name'),
        line1: s('line1'),
        line2: s('line2'),
        city: s('city'),
        postalCode: s('postalCode'),
        countryCode: opts?.countryCode ?? 'PL',
      },
      shippingMethod: method?.id,
      pickupPointId: method?.pickupPoint ? pickup : undefined,
      paymentMethod: payment,
      invoice: wantInvoice ? { company: s('company'), nip } : undefined,
      consents: { terms: f.get('terms') === 'on', marketing: f.get('marketing') === 'on' },
      locale,
      attribution: readAttribution(),
    });
  }

  const err = (path: string) => fieldErrors[path] ?? fieldErrors[`address.${path}`];
  const points = (opts?.pickupPoints ?? []).filter((p) => p.carrier === method?.carrier);
  const disabled = opts?.checkoutEnabled === false;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-12 lg:grid-cols-[1fr_420px]">
      <div className="grid content-start gap-10">
        <PageTitle eyebrow={`${opts?.countryCode ?? ''} · ${currency}`}>{t('title')}</PageTitle>
        {disabled ? <Notice tone="error">{t('disabled')}</Notice> : null}

        <Section title={t('contact')} id="contact">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('email')}
              name="email"
              type="email"
              autoComplete="email"
              required
              error={err('email')}
            />
            <Field
              label={t('phone')}
              name="phone"
              type="tel"
              autoComplete="tel"
              error={err('phone')}
            />
          </div>
        </Section>

        <Section title={t('address')} id="address">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              className="sm:col-span-2"
              label={t('name')}
              name="name"
              autoComplete="name"
              required
              error={err('name')}
            />
            <Field
              className="sm:col-span-2"
              label={t('line1')}
              name="line1"
              autoComplete="address-line1"
              required
              error={err('line1')}
            />
            <Field
              className="sm:col-span-2"
              label={t('line2')}
              name="line2"
              autoComplete="address-line2"
            />
            <Field
              label={t('postal')}
              name="postalCode"
              autoComplete="postal-code"
              placeholder="00-000"
              required
              error={err('postalCode')}
            />
            <Field
              label={t('city')}
              name="city"
              autoComplete="address-level2"
              required
              error={err('city')}
            />
            <Field
              className="sm:col-span-2"
              label={t('country')}
              name="country"
              value={opts?.countryCode ?? 'PL'}
              readOnly
              hint={t('countryNote')}
            />
          </div>
        </Section>

        <Section title={t('delivery')} id="delivery">
          <div className="grid gap-2" role="radiogroup" aria-label={t('delivery')}>
            {methods.map((m) => (
              <OptionCard
                key={m.id}
                name="shipping"
                value={m.id}
                checked={m.id === method?.id}
                onChange={(v) => {
                  setShipping(v);
                  setPickup('');
                  if (!methods.find((x) => x.id === v)?.codAllowed && payment === 'cod')
                    setPayment('card');
                }}
                title={m.label[locale]}
                meta={t('eta', { from: date(m.eta.from), to: date(m.eta.to) })}
                aside={m.priceMinor === 0 ? tc('freeShipping') : money(m.priceMinor, currency)}
              />
            ))}
          </div>
          {method?.pickupPoint ? (
            <Select
              label={t('pickup')}
              name="pickupPointId"
              value={pickup}
              onChange={(e) => {
                setPickup(e.target.value);
              }}
              aria-invalid={err('pickupPointId') ? true : undefined}
            >
              <option value="">{t('choosePickup')}</option>
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} - {p.address}, {p.city}
                </option>
              ))}
            </Select>
          ) : null}
          {err('pickupPointId') ? (
            <p className="text-xs text-red-600">{err('pickupPointId')}</p>
          ) : null}
        </Section>

        <Section title={t('payment')} id="payment">
          <div className="grid gap-2" role="radiogroup" aria-label={t('payment')}>
            {(['card', 'blik', 'p24', 'cod'] as const)
              .filter((p) => opts?.payment[p])
              .map((p) => (
                <OptionCard
                  key={p}
                  name="payment"
                  value={p}
                  checked={payment === p}
                  disabled={p === 'cod' && !method?.codAllowed}
                  onChange={(v) => {
                    setPayment(v as PaymentMethod);
                  }}
                  title={
                    p === 'cod'
                      ? t('cod', { fee: money(opts?.payment.codFeeMinor ?? 0, currency) })
                      : t(p)
                  }
                />
              ))}
          </div>
          <p className="text-ink-muted text-xs">{t('simulator')}</p>
        </Section>

        <Section title={t('invoiceTitle')} id="invoice">
          <Check
            label={t('invoice')}
            checked={wantInvoice}
            onChange={(e) => {
              setWantInvoice(e.target.checked);
            }}
          />
          {wantInvoice ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t('company')}
                name="company"
                autoComplete="organization"
                required
                error={err('invoice.company')}
              />
              <Field
                label={t('nip')}
                name="nip"
                inputMode="numeric"
                required
                error={err('invoice.nip')}
              />
            </div>
          ) : null}
        </Section>

        <Section title={t('consentsTitle')} id="consents">
          <Check
            name="terms"
            required
            label={
              <>
                {t('terms')}{' '}
                <a
                  href={hrefFor(locale, 'info', 'terms')}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {t('termsLink')}
                </a>
              </>
            }
          />
          <Check name="marketing" label={t('marketing')} />
        </Section>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="bg-surface grid gap-5 rounded-lg p-6">
          <h2 className="text-lg font-medium tracking-tight">{t('summary')}</h2>
          <ul className="grid gap-3">
            {view.lines.map((l) => (
              <li key={l.variantId} className="flex items-center gap-3 text-sm">
                <span className="bg-tile h-14 w-11 shrink-0 overflow-hidden rounded-sm">
                  {l.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnail
                    <img src={l.posterUrl} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </span>
                <span className="grid flex-1">
                  <span className="font-medium">{l.name}</span>
                  <span className="text-ink-muted text-xs">
                    {l.scaleMm} mm · {l.finish === 'painted' ? t('painted') : t('unpainted')} · ×
                    {l.quantity}
                  </span>
                </span>
                <span className="tabular">{money(l.lineTotalMinor, currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="border-line tabular grid grid-cols-[1fr_auto] gap-y-2 border-t pt-4 text-sm">
            <dt className="text-ink-muted">{tc('subtotal')}</dt>
            <dd>{money(view.pricing.subtotalMinor, currency)}</dd>
            {view.pricing.discountMinor > 0 ? (
              <>
                <dt className="text-ink-muted">
                  {tc('discount')}{' '}
                  {view.pricing.couponApplied ? `(${view.pricing.couponApplied})` : ''}
                </dt>
                <dd>−{money(view.pricing.discountMinor, currency)}</dd>
              </>
            ) : null}
            <dt className="text-ink-muted">{tc('shipping')}</dt>
            <dd>
              {view.pricing.shippingMinor === 0
                ? tc('freeShipping')
                : money(view.pricing.shippingMinor, currency)}
            </dd>
            {view.pricing.codFeeMinor > 0 ? (
              <>
                <dt className="text-ink-muted">{t('codFee')}</dt>
                <dd>{money(view.pricing.codFeeMinor, currency)}</dd>
              </>
            ) : null}
            <dt className="border-line mt-2 border-t pt-3 text-base font-medium">{tc('total')}</dt>
            <dd className="border-line mt-2 border-t pt-3 text-base font-medium">
              {money(view.pricing.totalMinor, currency)}
            </dd>
            <dt className="text-ink-muted col-span-2 text-xs">
              {t('vatIncluded', { amount: money(view.pricing.vatMinor, currency) })}
            </dt>
          </dl>
          <Button
            type="submit"
            size="lg"
            disabled={disabled || submit.isPending || summary.isFetching}
          >
            {submit.isPending ? '…' : t('submit')}
          </Button>
          <p className="text-ink-muted text-xs leading-relaxed">{t('withdrawalNote')}</p>
        </div>
      </aside>
    </form>
  );
}
