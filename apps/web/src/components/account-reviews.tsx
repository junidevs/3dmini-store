'use client';

import type { ReviewableItem } from '@3dmini/contracts';
import { Badge, Button } from '@3dmini/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type KeyboardEvent, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/client-api';
import { Field, TextArea, formText, useDate } from './fields';

const STAR_PATH =
  'M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.87l-5.5 2.88 1.05-6.12L3.1 9.3l6.15-.9z';

/** 1-5 star input as a radio group (arrow keys move, the value is announced). */
function StarInput({
  value,
  onChange,
  label,
  starLabel,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  starLabel: (n: number) => string;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(Math.min(5, value + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(Math.max(1, value - 1));
    }
  };
  return (
    <fieldset className="grid gap-1.5">
      <legend className="text-ink-muted mb-1.5 text-sm">{label}</legend>
      <div
        role="radiogroup"
        aria-label={label}
        className="flex gap-1"
        onKeyDown={onKey}
        onMouseLeave={() => {
          setHover(0);
        }}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={starLabel(n)}
            tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
            onMouseEnter={() => {
              setHover(n);
            }}
            onClick={() => {
              onChange(n);
            }}
            className="text-ink grid size-9 place-items-center rounded-full transition-transform hover:scale-110"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
              <path
                d={STAR_PATH}
                fill={n <= shown ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ReviewForm({
  item,
  defaultName,
  onDone,
}: {
  item: ReviewableItem;
  defaultName: string;
  onDone: () => void;
}) {
  const t = useTranslations('account');
  const tn = useTranslations('notify');
  const locale = useLocale() as AppLocale;
  const qc = useQueryClient();
  const [rating, setRating] = useState(item.review?.rating ?? 0);
  const send = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api('/account/reviews', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['account-reviews'] });
      onDone();
    },
    meta: { success: tn('reviewSent') },
  });
  return (
    <form
      className="grid gap-4 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        send.mutate({
          productId: item.productId,
          rating,
          title: formText(f, 'title'),
          body: formText(f, 'body'),
          displayName: formText(f, 'displayName'),
          locale,
        });
      }}
    >
      <StarInput
        value={rating}
        onChange={setRating}
        label={t('reviewRating')}
        starLabel={(n) => t('reviewStar', { n })}
      />
      <Field
        label={t('reviewTitle')}
        name="title"
        maxLength={120}
        defaultValue={item.review?.title ?? ''}
      />
      <TextArea
        label={t('reviewBody')}
        name="body"
        required
        minLength={10}
        maxLength={4000}
        rows={5}
        defaultValue={item.review?.body ?? ''}
        placeholder={t('reviewBodyHint')}
      />
      <Field
        label={t('reviewName')}
        name="displayName"
        required
        maxLength={40}
        defaultValue={defaultName}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={send.isPending || rating === 0}>
          {t('reviewSubmit')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('reviewCancel')}
        </Button>
      </div>
    </form>
  );
}

/** "Reviews of your purchases": every shipped product, with its review status or a form. */
export function AccountReviews({ customerName }: { customerName: string | null }) {
  const t = useTranslations('account');
  const locale = useLocale() as AppLocale;
  const date = useDate();
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['account-reviews', locale],
    queryFn: () => api<ReviewableItem[]>(`/account/reviews?locale=${locale}`),
  });
  // "Anna Kowalska" -> "Anna K." (privacy by default; the customer can change it).
  const parts = (customerName ?? '').trim().split(/\s+/).filter(Boolean);
  const defaultName = parts.length
    ? `${parts[0] ?? ''}${parts[1] ? ` ${parts[1].charAt(0)}.` : ''}`
    : '';
  return (
    <section id="opinie" aria-labelledby="reviews-h" className="grid scroll-mt-24 gap-4">
      <h2 id="reviews-h" className="text-lg font-medium tracking-tight">
        {t('reviews')}
      </h2>
      {list.data?.length ? (
        <ul className="border-line divide-line divide-y rounded-lg border">
          {list.data.map((item) => (
            <li key={item.productId} className="px-5 py-4">
              <div className="flex flex-wrap items-center gap-4">
                {item.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small thumbnail
                  <img
                    src={item.posterUrl}
                    alt=""
                    className="bg-tile size-14 rounded-md object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="bg-tile size-14 rounded-md" aria-hidden />
                )}
                <span className="grid min-w-0 flex-1">
                  <a
                    href={hrefFor(locale, 'product', item.slug)}
                    className="truncate font-medium underline-offset-4 hover:underline"
                  >
                    {item.name}
                  </a>
                  <span className="text-ink-muted text-xs">
                    {t('reviewOrder', { number: item.orderNumber })} · {date(item.boughtAt)}
                  </span>
                </span>
                {item.review ? <Badge>{t(`reviewStatus_${item.review.status}`)}</Badge> : null}
                {open === item.productId ? null : (
                  <Button
                    size="sm"
                    variant={item.review ? 'ghost' : 'secondary'}
                    onClick={() => {
                      setOpen(item.productId);
                    }}
                  >
                    {item.review ? t('reviewEdit') : t('reviewWrite')}
                  </Button>
                )}
              </div>
              {open === item.productId ? (
                <ReviewForm
                  item={item}
                  defaultName={defaultName}
                  onDone={() => {
                    setOpen(null);
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : list.isLoading ? (
        <div className="bg-tile h-20 animate-pulse rounded-lg" />
      ) : (
        <p className="text-ink-muted text-sm">{t('reviewsEmpty')}</p>
      )}
    </section>
  );
}
