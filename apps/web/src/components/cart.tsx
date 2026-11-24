'use client';

import { formatMoney } from '@3dmini/contracts';
import { toast } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { type ReactNode, createContext, useContext, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { type Cart, api } from '../lib/client-api';

const CartUi = createContext<{ open: boolean; setOpen: (v: boolean) => void }>({
  open: false,
  setOpen: () => undefined,
});

export function CartUiProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <CartUi.Provider value={{ open, setOpen }}>
      {children}
      <CartDrawer />
    </CartUi.Provider>
  );
}

export function useCart() {
  return useQuery({ queryKey: ['cart'], queryFn: () => api<Cart>('/cart') });
}

function useMoney() {
  const locale = useLocale();
  return (minor: number, currency: Cart['currency']) =>
    formatMoney({ amountMinor: minor, currency }, locale === 'pl' ? 'pl-PL' : 'en-IE');
}

/** Optimistic quantity updates; the server response (authoritative prices) replaces the guess. */
function useSetQuantity() {
  const qc = useQueryClient();
  const tn = useTranslations('notify');
  return useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) =>
      quantity === 0
        ? api<Cart>(`/cart/lines/${variantId}`, { method: 'DELETE' })
        : api<Cart>(`/cart/lines/${variantId}`, { method: 'PUT', body: { quantity } }),
    onMutate: async ({ variantId, quantity }) => {
      await qc.cancelQueries({ queryKey: ['cart'] });
      const prev = qc.getQueryData<Cart>(['cart']);
      if (prev) {
        qc.setQueryData<Cart>(['cart'], {
          ...prev,
          lines: prev.lines
            .filter((l) => l.variantId !== variantId || quantity > 0)
            .map((l) => (l.variantId === variantId ? { ...l, quantity } : l)),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['cart'], ctx.prev);
    },
    onSuccess: (cart, { quantity }) => {
      qc.setQueryData(['cart'], cart);
      // One replaceable toast, so fast +/- clicks do not stack notifications.
      toast.success(quantity === 0 ? tn('cartRemoved') : tn('cartUpdated'), { id: 'cart-qty' });
    },
  });
}

export function CartButton() {
  const { data } = useCart();
  const { setOpen } = useContext(CartUi);
  const t = useTranslations('cart');
  const count = data?.lines.reduce((a, l) => a + l.quantity, 0) ?? 0;
  return (
    <button
      type="button"
      onClick={() => {
        setOpen(true);
      }}
      className="border-line hover:bg-tile rounded-pill relative inline-flex h-9 items-center gap-2 border px-3.5 text-sm"
    >
      {t('title')}
      <span className="tabular bg-accent text-accent-ink grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-medium">
        {count}
      </span>
    </button>
  );
}

function CartDrawer() {
  const { open, setOpen } = useContext(CartUi);
  const { data: cart, isLoading } = useCart();
  const setQuantity = useSetQuantity();
  const qc = useQueryClient();
  const t = useTranslations('cart');
  const locale = useLocale() as AppLocale;
  const money = useMoney();
  const tn = useTranslations('notify');
  const [code, setCode] = useState('');
  const coupon = useMutation({
    mutationFn: (c: string | null) =>
      c
        ? api<Cart>('/cart/coupon', { method: 'POST', body: { code: c } })
        : api<Cart>('/cart/coupon', { method: 'DELETE' }),
    onSuccess: (data, c) => {
      qc.setQueryData(['cart'], data);
      setCode('');
      toast.success(c ? tn('couponApplied') : tn('couponRemoved'));
    },
  });
  const p = cart?.pricing;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content
          className="bg-surface text-ink shadow-pop fixed top-0 right-0 z-50 flex h-dvh w-full max-w-md flex-col"
          aria-describedby={undefined}
        >
          <div className="border-line flex items-center justify-between border-b px-6 py-5">
            <Dialog.Title className="text-lg font-medium tracking-tight">{t('title')}</Dialog.Title>
            <Dialog.Close className="text-ink-muted hover:text-ink text-sm">✕</Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-4">
            {isLoading ? <div className="bg-tile h-24 animate-pulse rounded-md" /> : null}
            {cart && cart.lines.length === 0 ? (
              <p className="text-ink-muted py-10 text-center text-sm">{t('empty')}</p>
            ) : null}
            <ul className="divide-line divide-y">
              {cart?.lines.map((l) => (
                <li key={l.variantId} className="flex gap-4 py-4">
                  <span className="bg-tile h-20 w-16 shrink-0 overflow-hidden rounded-sm">
                    {l.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- small cart thumbnail
                      <img src={l.posterUrl} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </span>
                  <div className="grid flex-1 gap-1 text-sm">
                    <a href={hrefFor(locale, 'product', l.productSlug)} className="font-medium">
                      {l.name}
                    </a>
                    <span className="text-ink-muted font-mono text-xs">
                      {l.scaleMm} mm · {l.sku}
                    </span>
                    <div className="mt-1 flex items-center justify-between">
                      <div className="border-line rounded-pill flex items-center border">
                        <button
                          type="button"
                          className="px-2.5 py-0.5"
                          aria-label="-"
                          onClick={() => {
                            setQuantity.mutate({
                              variantId: l.variantId,
                              quantity: l.quantity - 1,
                            });
                          }}
                        >
                          −
                        </button>
                        <span className="tabular w-6 text-center">{l.quantity}</span>
                        <button
                          type="button"
                          className="px-2.5 py-0.5 disabled:opacity-30"
                          aria-label="+"
                          disabled={l.available !== null && l.quantity >= l.available}
                          onClick={() => {
                            setQuantity.mutate({
                              variantId: l.variantId,
                              quantity: l.quantity + 1,
                            });
                          }}
                        >
                          +
                        </button>
                      </div>
                      <span className="tabular font-medium">
                        {money(l.lineTotalMinor, cart.currency)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {cart && p && cart.lines.length > 0 ? (
            <div className="border-line grid gap-3 border-t px-6 py-5 text-sm">
              {p.remainingToFreeShippingMinor !== null && cart.freeShippingThresholdMinor ? (
                <div className="grid gap-1.5">
                  <p className="text-ink-muted text-xs">
                    {p.remainingToFreeShippingMinor > 0
                      ? t('freeShippingLeft', {
                          amount: money(p.remainingToFreeShippingMinor, cart.currency),
                        })
                      : t('freeShipping')}
                  </p>
                  <div className="bg-tile h-1 overflow-hidden rounded-full">
                    <div
                      className="bg-accent h-full"
                      style={{
                        width: `${Math.min(100, 100 - (p.remainingToFreeShippingMinor / cart.freeShippingThresholdMinor) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.trim()) coupon.mutate(code.trim());
                }}
              >
                <input
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                  }}
                  placeholder={t('coupon')}
                  className="border-line bg-bg h-9 flex-1 rounded-sm border px-3 text-sm uppercase"
                  aria-label={t('coupon')}
                />
                <button className="border-line rounded-pill border px-4 text-xs" type="submit">
                  {t('apply')}
                </button>
              </form>
              <dl className="tabular grid grid-cols-2 gap-y-1">
                <dt className="text-ink-muted">{t('subtotal')}</dt>
                <dd className="text-right">{money(p.subtotalMinor, cart.currency)}</dd>
                {p.discountMinor > 0 ? (
                  <>
                    <dt className="text-ink-muted">
                      {t('discount')} ({p.couponApplied}){' '}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          coupon.mutate(null);
                        }}
                      >
                        {t('remove')}
                      </button>
                    </dt>
                    <dd className="text-right">−{money(p.discountMinor, cart.currency)}</dd>
                  </>
                ) : null}
                <dt className="text-ink-muted">{t('shipping')}</dt>
                <dd className="text-right">
                  {p.freeShipping
                    ? t('freeShipping')
                    : `${t('shippingFrom')} ${money(p.shippingMinor, cart.currency)}`}
                </dd>
                <dt className="font-medium">{t('total')}</dt>
                <dd className="text-right text-base font-medium">
                  {money(p.totalMinor, cart.currency)}
                </dd>
              </dl>
              <p className="text-ink-muted text-xs">{t('vatIncl')}</p>
              <a
                href={hrefFor(locale, 'checkout')}
                className="bg-accent text-accent-ink rounded-pill h-11 text-center leading-[2.75rem] font-medium"
              >
                {t('checkout')}
              </a>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface VariantOption {
  id: string;
  scaleMm: number;
  finish: 'unpainted' | 'painted';
  priceMinor: number | null;
  compareAtMinor: number | null;
  /** Omnibus: lowest price of the 30 days before the reduction (shown with compareAt). */
  lowest30dMinor?: number | null;
  available: number;
}

export interface AddToCartLabels {
  painted: string;
  unpainted: string;
  add: string;
  scale?: string;
  finish?: string;
  lowest30d?: string;
  regular?: string;
  /** VAT / VAT-exempt note for the market (the only price note on the page). */
  taxNote?: string;
}

/**
 * The purchase block of the product page and the only place its price is shown: scale and
 * finish chips, the selected variant's price (with the Omnibus note when reduced), the tax note
 * and add-to-cart with stock and drop-cap feedback.
 */
export function AddToCart({
  variants,
  currency,
  availability,
  limitedCap,
  labels,
}: {
  variants: VariantOption[];
  currency: Cart['currency'];
  availability: string;
  limitedCap: number | null;
  labels: AddToCartLabels;
}) {
  const t = useTranslations('cart');
  const tn = useTranslations('notify');
  const money = useMoney();
  const qc = useQueryClient();
  const { setOpen } = useContext(CartUi);
  const scales = [...new Set(variants.map((v) => v.scaleMm))].sort((a, b) => a - b);
  const [scale, setScale] = useState(scales[0] ?? 32);
  const finishes = variants.filter((v) => v.scaleMm === scale);
  const [finish, setFinish] = useState<'unpainted' | 'painted'>(finishes[0]?.finish ?? 'unpainted');
  const variant = variants.find((v) => v.scaleMm === scale && v.finish === finish) ?? finishes[0];
  const stocked = availability === 'in_stock';
  const soldOut = stocked && (variant?.available ?? 0) <= 0;
  const add = useMutation({
    mutationFn: () =>
      api<Cart>('/cart/lines', { method: 'POST', body: { variantId: variant?.id, quantity: 1 } }),
    onSuccess: (cart) => {
      qc.setQueryData(['cart'], cart);
      setOpen(true);
    },
    meta: { success: tn('cartAdded') },
  });
  const chip = (active: boolean) =>
    `rounded-pill border px-4 py-2 text-sm transition-colors ${active ? 'border-ink bg-ink text-bg' : 'border-line hover:border-ink-muted'}`;
  const reduced =
    variant?.compareAtMinor != null &&
    variant.priceMinor != null &&
    variant.compareAtMinor > variant.priceMinor;
  const notes = [
    stocked && variant && variant.available > 0 && variant.available <= 5
      ? t('left', { n: variant.available })
      : null,
    stocked ? null : t('madeToOrder'),
    limitedCap ? t('limited', { n: limitedCap }) : null,
  ].filter(Boolean);
  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        <fieldset className="grid gap-2">
          <legend className="text-ink-muted mb-2 text-xs">{labels.scale ?? t('choose')}</legend>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label={labels.scale ?? 'Skala'}
          >
            {scales.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scale === s}
                className={`${chip(scale === s)} tabular font-mono`}
                onClick={() => {
                  setScale(s);
                }}
              >
                {s} mm
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="text-ink-muted mb-2 text-xs">{labels.finish ?? ''}</legend>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label={labels.finish ?? 'Wykończenie'}
          >
            {finishes.map((v) => (
              <button
                key={v.finish}
                type="button"
                role="radio"
                aria-checked={finish === v.finish}
                className={chip(finish === v.finish)}
                onClick={() => {
                  setFinish(v.finish);
                }}
              >
                {v.finish === 'painted' ? labels.painted : labels.unpainted}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      {variant && variant.priceMinor !== null ? (
        <div className="grid gap-1" data-testid="product-price">
          <p className="tabular flex items-baseline gap-3">
            <span
              className={`text-3xl font-medium tracking-tight ${reduced ? 'text-highlight' : ''}`}
            >
              {money(variant.priceMinor, currency)}
            </span>
            {reduced && variant.compareAtMinor != null ? (
              <s className="text-ink-muted text-base">
                <span className="sr-only">{labels.regular ?? ''}: </span>
                {money(variant.compareAtMinor, currency)}
              </s>
            ) : null}
          </p>
          {reduced && variant.lowest30dMinor != null && labels.lowest30d ? (
            <p className="tabular text-ink-muted text-xs">
              {labels.lowest30d}: {money(variant.lowest30dMinor, currency)}
            </p>
          ) : null}
          {labels.taxNote ? <p className="text-ink-muted text-xs">{labels.taxNote}</p> : null}
        </div>
      ) : null}
      <button
        type="button"
        disabled={!variant || soldOut || add.isPending || variant.priceMinor === null}
        onClick={() => {
          add.mutate();
        }}
        className="bg-accent text-accent-ink rounded-pill h-12 font-medium transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {soldOut ? t('outOfStock') : add.isPending ? '…' : labels.add}
      </button>
      {notes.length ? <p className="text-ink-muted -mt-2 text-xs">{notes.join(' · ')}</p> : null}
    </div>
  );
}
