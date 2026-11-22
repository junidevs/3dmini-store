/**
 * Omnibus Directive helper (ADR-0020): the lowest price applied during the 30 days before the
 * current price took effect. Pure function over a variant's price history in one currency.
 */
export interface PricePoint {
  amountMinor: number;
  validFrom: Date;
}

export const OMNIBUS_WINDOW_DAYS = 30;

export function lowestPriorPrice(
  history: readonly PricePoint[],
  now: Date = new Date(),
): number | null {
  const effective = history
    .filter((p) => p.validFrom.getTime() <= now.getTime())
    .sort((a, b) => a.validFrom.getTime() - b.validFrom.getTime());
  const current = effective.at(-1);
  if (!current) return null;
  const windowEnd = current.validFrom.getTime();
  const windowStart = windowEnd - OMNIBUS_WINDOW_DAYS * 86_400_000;
  const prior = effective.slice(0, -1);
  if (prior.length === 0) return null;
  let lowest: number | null = null;
  for (const [i, point] of prior.entries()) {
    const until = (prior[i + 1] ?? current).validFrom.getTime();
    // The point was in effect during [validFrom, until); keep it if that overlaps the window.
    if (until > windowStart && point.validFrom.getTime() < windowEnd) {
      lowest = lowest === null ? point.amountMinor : Math.min(lowest, point.amountMinor);
    }
  }
  return lowest;
}
