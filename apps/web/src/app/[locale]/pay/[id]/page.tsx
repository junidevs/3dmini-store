import { formatMoney } from '@3dmini/contracts';
import { Button } from '@3dmini/ui';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { type AppLocale, hrefFor } from '../../../../i18n/routing';
import { env } from '../../../../env';

const API = env.API_INTERNAL_URL;

export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

const paymentSchema = z.object({
  id: z.string(),
  status: z.string(),
  method: z.string(),
  amountMinor: z.number(),
  currency: z.enum(['PLN', 'EUR', 'USD']),
  orderNumber: z.string(),
});

const tokenRe = /^[A-Za-z0-9_-]{16,64}$/;
const numberRe = /^3DM-\d{4}-\d{1,9}$/;

/** After payment the buyer lands on the order page (lookup token kept so no login is needed). */
function orderHref(locale: AppLocale, number: string, token: string | undefined, extra: string) {
  const params = new URLSearchParams();
  if (token && tokenRe.test(token)) params.set('t', token);
  if (extra) params.set(extra, '1');
  const qs = params.toString();
  return `${hrefFor(locale, 'order', number)}${qs ? `?${qs}` : ''}`;
}

/**
 * Local payment simulator: the stand-in for Stripe Checkout (ADR-0023). The "success" button
 * calls the signed simulator endpoint, which runs the same code path as the Stripe webhook.
 */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: AppLocale; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale, id }, sp, t] = await Promise.all([params, searchParams, getTranslations('pay')]);
  const s = typeof sp.s === 'string' ? sp.s : '';
  const token = typeof sp.t === 'string' ? sp.t : undefined;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[A-Za-z0-9_-]{8,64}$/.test(s)) notFound();
  const res = await fetch(`${API}/v1/payments/simulator/${id}?s=${encodeURIComponent(s)}`, {
    cache: 'no-store',
  });
  if (!res.ok) notFound();
  const payment = paymentSchema.parse(await res.json());
  if (!numberRe.test(payment.orderNumber)) notFound();

  async function complete(formData: FormData) {
    'use server';
    const outcome = formData.get('outcome') === 'failure' ? 'failure' : 'success';
    const r = await fetch(`${API}/v1/payments/simulator/${id}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ s, outcome }),
      cache: 'no-store',
    });
    if (!r.ok) throw new Error(`payment simulator ${r.status}`);
    redirect(orderHref(locale, payment.orderNumber, token, outcome === 'success' ? 'placed' : ''));
  }

  const amount = formatMoney(
    { amountMinor: payment.amountMinor, currency: payment.currency },
    locale === 'pl' ? 'pl-PL' : 'en-IE',
  );
  const pending = payment.status === 'pending';
  return (
    <div className="mx-auto grid w-full max-w-md gap-8 py-16">
      <div className="grid gap-2 text-center">
        <p className="text-ink-muted font-mono text-xs tracking-[0.12em] uppercase">
          {payment.method}
        </p>
        <h1 className="text-3xl font-medium tracking-tight">{t('title')}</h1>
        <p className="text-ink-muted text-sm">{t('note')}</p>
      </div>
      <div className="bg-surface grid gap-6 rounded-lg p-8 text-center">
        <div className="grid gap-1">
          <p className="text-ink-muted text-sm">
            {t('amount')} · {payment.orderNumber}
          </p>
          <p className="tabular text-4xl font-medium tracking-tight">{amount}</p>
        </div>
        {pending ? (
          <form action={complete} className="grid gap-2">
            <Button type="submit" name="outcome" value="success" size="lg">
              {t('success')}
            </Button>
            <Button type="submit" name="outcome" value="failure" variant="ghost">
              {t('failure')}
            </Button>
          </form>
        ) : (
          <div className="grid gap-3">
            <p>{t('done')}</p>
            <a
              href={orderHref(locale, payment.orderNumber, token, '')}
              className="underline underline-offset-4"
            >
              {t('toOrder')}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
