import type { RatingSummary, ReviewList } from '@3dmini/contracts';

const STAR =
  'M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.87l-5.5 2.88 1.05-6.12L3.1 9.3l6.15-.9z';

/** Five stars filled to `value` (0-5); decorative - the number is always written next to it. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="text-ink inline-flex gap-0.5" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24">
            <defs>
              <linearGradient id={`star-${String(i)}-${String(Math.round(fill * 100))}`}>
                <stop offset={`${String(fill * 100)}%`} stopColor="currentColor" />
                <stop
                  offset={`${String(fill * 100)}%`}
                  stopColor="currentColor"
                  stopOpacity="0.18"
                />
              </linearGradient>
            </defs>
            <path d={STAR} fill={`url(#star-${String(i)}-${String(Math.round(fill * 100))})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** Rating next to the product name: links to the reviews section. */
export function RatingLine({
  summary,
  label,
}: {
  summary: RatingSummary;
  /** e.g. "4,8 na 5 - 12 opinii" for screen readers and the visible count. */
  label: { average: string; count: string };
}) {
  return (
    <a
      href="#opinie"
      className="text-ink-muted hover:text-ink inline-flex items-center gap-2 text-sm transition-colors"
      aria-label={`${label.average}, ${label.count}`}
    >
      <Stars value={summary.average} />
      <span className="tabular text-ink font-medium">{label.average.split(' ')[0]}</span>
      <span className="underline-offset-4 hover:underline">{label.count}</span>
    </a>
  );
}

export interface ReviewsLabels {
  title: string;
  verification: string;
  empty: string;
  write: string;
  writeHref: string;
  average: string;
  count: string;
  verified: string;
  reply: string;
  stars: (n: number) => string;
  date: (iso: string) => string;
}

/** Reviews of the product page: summary, distribution, how reviews are verified, the list. */
export function ReviewsSection({ list, labels }: { list: ReviewList; labels: ReviewsLabels }) {
  const s = list.summary;
  return (
    <section
      id="opinie"
      aria-labelledby="reviews-h"
      className="border-line scroll-mt-24 border-t pt-12"
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-5">
          <h2 id="reviews-h" className="text-2xl font-medium tracking-tight">
            {labels.title}
          </h2>
          {s ? (
            <div className="grid gap-4">
              <p className="flex items-baseline gap-3">
                <span className="tabular text-5xl font-medium tracking-tight">
                  {s.average.toFixed(1).replace('.', ',')}
                </span>
                <span className="grid gap-1">
                  <Stars value={s.average} size={16} />
                  <span className="text-ink-muted text-sm">{labels.count}</span>
                </span>
              </p>
              <dl className="grid gap-1.5 text-xs">
                {s.distribution.map((n, i) => (
                  <div key={5 - i} className="grid grid-cols-[3.5rem_1fr_2rem] items-center gap-3">
                    <dt className="text-ink-muted">{labels.stars(5 - i)}</dt>
                    <dd className="bg-tile h-1.5 overflow-hidden rounded-full">
                      <span
                        className="bg-ink block h-full rounded-full"
                        style={{ width: `${String(s.count ? (n / s.count) * 100 : 0)}%` }}
                      />
                    </dd>
                    <dd className="tabular text-ink-muted text-right">{n}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <p className="text-ink-muted text-sm">{labels.empty}</p>
          )}
          <p className="text-ink-muted text-xs leading-relaxed">{labels.verification}</p>
          <a
            href={labels.writeHref}
            className="border-line hover:border-ink rounded-pill inline-flex h-10 w-fit items-center border px-5 text-sm transition-colors"
          >
            {labels.write}
          </a>
        </div>
        {list.items.length ? (
          <ul className="divide-line grid divide-y">
            {list.items.map((r) => (
              <li key={r.id} className="grid gap-2 py-6 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Stars value={r.rating} />
                  <span className="sr-only">{labels.stars(r.rating)}</span>
                  {r.title ? <h3 className="font-medium">{r.title}</h3> : null}
                </div>
                <p className="text-ink/90 max-w-prose leading-relaxed whitespace-pre-line">
                  {r.body}
                </p>
                <p className="text-ink-muted text-xs">
                  {r.displayName} · {labels.date(r.createdAt)} · {labels.verified}
                  {r.variant ? ` · ${r.variant}` : ''}
                </p>
                {r.reply ? (
                  <div className="border-line mt-2 max-w-prose border-l-2 pl-4 text-sm">
                    <p className="text-ink-muted mb-1 text-xs">{labels.reply}</p>
                    <p className="whitespace-pre-line">{r.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
