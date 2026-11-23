import { ExternalLink } from 'lucide-react';
import { connection } from 'next/server';
import { TrendBadge } from '../../components/trend-badge';
import { EmptyState, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { type TrendItem, adminGet } from '../../lib/api';
import { pln } from '../../lib/format';

export const metadata = { title: 'Trendy' };

const SHOP_URL = process.env.SHOP_PUBLIC_URL ?? 'http://localhost:3000';
const PERIODS = [7, 30] as const;

function Delta({ now, before }: { now: number; before: number }) {
  return (
    <span className="tabular whitespace-nowrap">
      <strong className="font-medium">{now}</strong>
      <span className="text-ink-muted text-xs"> / {before}</span>
    </span>
  );
}

/**
 * Trending products from first-party signals: anonymous page views (no cookies), paid units,
 * wishlist adds and back-in-stock sign-ups, compared with the previous period of equal length.
 */
export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await connection();
  const requested = Number((await searchParams).days);
  const days = PERIODS.find((p) => p === requested) ?? 7;
  const { items } = await adminGet<{ days: number; items: TrendItem[] }>(`/trends?days=${days}`);
  return (
    <>
      <PageHeader
        title="Trendy"
        description="Które produkty zyskują zainteresowanie: wyświetlenia strony (anonimowe, bez cookies), sprzedane sztuki, dodania do listy życzeń i zapisy na powiadomienia - w porównaniu z poprzednim okresem."
        actions={
          <nav className="flex gap-1 text-sm" aria-label="Okres">
            {PERIODS.map((p) => (
              <a
                key={p}
                href={`/trends?days=${p}`}
                aria-current={p === days ? 'page' : undefined}
                className={`rounded-pill h-9 px-4 leading-9 ${p === days ? 'bg-tile font-medium' : 'text-ink-muted hover:bg-tile'}`}
              >
                {p} dni
              </a>
            ))}
          </nav>
        }
      />
      {items.length === 0 ? (
        <EmptyState title="Brak danych w tym okresie">
          Wyświetlenia liczą się od momentu wdrożenia licznika. Wróć, gdy sklep zbierze ruch.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Produkt</Th>
              <Th>Trend</Th>
              <Th>Wyświetlenia</Th>
              <Th>Sprzedane szt.</Th>
              <Th>Sprzedaż PLN</Th>
              <Th>Lista życzeń</Th>
              <Th>Powiadomienia</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((t, i) => (
              <tr key={t.productId}>
                <Td className="text-ink-muted">{i + 1}</Td>
                <Td>
                  <div className="flex min-w-48 items-center gap-2">
                    <a href={`/products/${t.productId}`} className="font-medium hover:underline">
                      {t.name}
                    </a>
                    {t.slug && t.status === 'active' ? (
                      <a
                        href={`${SHOP_URL}/produkt/${t.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${t.name} w sklepie`}
                        className="text-ink-muted hover:text-ink"
                      >
                        <ExternalLink size={12} aria-hidden />
                      </a>
                    ) : null}
                    {t.status !== 'active' ? <Pill tone="draft">{t.status}</Pill> : null}
                  </div>
                </Td>
                <Td>
                  <TrendBadge item={t} />
                </Td>
                <Td>
                  <Delta now={t.views} before={t.viewsPrev} />
                </Td>
                <Td>
                  <Delta now={t.units} before={t.unitsPrev} />
                </Td>
                <Td className="whitespace-nowrap">{pln(t.revenueMinor)}</Td>
                <Td>{t.wishlist}</Td>
                <Td>{t.alerts}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="text-ink-muted mt-4 max-w-3xl text-xs">
        Liczby: bieżący okres / poprzedni okres tej samej długości. Ranking = wyświetlenia + 10 ×
        sprzedane sztuki + 3 × (lista życzeń + powiadomienia). Źródła ruchu, kampanie i konwersje
        znajdziesz w Google Analytics 4 / PostHog (po zgodzie klienta na analitykę).
      </p>
    </>
  );
}
