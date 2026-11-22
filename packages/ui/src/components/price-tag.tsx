import { type Money, formatMoney } from '@3dmini/contracts';
import { cn } from '../cn.js';

export interface PriceTagProps {
  current: Money;
  compareAt?: Money | null;
  lowest30d?: Money | null;
  locale: string;
  /** Prefix such as "od" / "from" for list prices. */
  prefix?: string;
  labels: { lowest30d: string; regular: string };
  className?: string;
}

/**
 * Price with Omnibus note: a reduced price always shows the lowest price of the previous
 * 30 days (MASTER_PROMPT <money_pricing_currencies>). Amounts come from the server only.
 */
export function PriceTag({
  current,
  compareAt,
  lowest30d,
  locale,
  prefix,
  labels,
  className,
}: PriceTagProps) {
  const reduced = compareAt != null && compareAt.amountMinor > current.amountMinor;
  return (
    <div className={cn('flex flex-col gap-0.5', className)}>
      <p className="tabular flex items-baseline gap-2">
        {prefix ? <span className="text-ink-muted text-sm">{prefix}</span> : null}
        <span className={cn('font-semibold', reduced && 'text-highlight')}>
          {formatMoney(current, locale)}
        </span>
        {reduced ? (
          <s className="text-ink-muted text-sm">
            <span className="sr-only">{labels.regular}: </span>
            {formatMoney(compareAt, locale)}
          </s>
        ) : null}
      </p>
      {reduced && lowest30d ? (
        <p className="tabular text-ink-muted text-xs">
          {labels.lowest30d}: {formatMoney(lowest30d, locale)}
        </p>
      ) : null}
    </div>
  );
}
