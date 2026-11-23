import { Plus } from 'lucide-react';
import { connection } from 'next/server';
import { TrendBadge } from '../components/trend-badge';
import { Card, ExternalAnchor, LinkButton, PageHeader, Pill, Stat } from '../components/ui';
import {
  type AdminSetting,
  type AuditItem,
  type LowResin,
  type Summary,
  type TrendItem,
  adminGet,
} from '../lib/api';
import { pln } from '../lib/format';

interface StockRow {
  variantId: string;
  productId: string;
  sku: string;
  name: string | null;
  availability: string;
  onHand: number;
  reserved: number;
}

interface Attention {
  openTasks: number;
  stockAlertsWaiting: number;
  readyToShip: number;
  toProduce: number;
  openTickets: number;
  ordersToday: number;
  paid7d: number;
  revenue7dMinor: number;
  pendingReturns: number;
  openClaims: number;
}

function Todo({ href, label, count }: { href: string; label: string; count: number }) {
  return (
    <a
      href={href}
      className="border-line hover:bg-tile flex items-center justify-between gap-3 rounded-sm border px-4 py-3 text-sm transition-colors"
    >
      <span>{label}</span>
      <span className={`tabular font-medium ${count > 0 ? 'text-ink' : 'text-ink-muted'}`}>
        {count}
      </span>
    </a>
  );
}

export default async function Dashboard() {
  await connection();
  const [s, audit, stock, settings, at, trends, lowResins] = await Promise.all([
    adminGet<Summary>('/summary'),
    adminGet<{ items: AuditItem[] }>('/audit?limit=8'),
    adminGet<StockRow[]>('/stock'),
    adminGet<AdminSetting[]>('/settings'),
    adminGet<Attention>('/attention'),
    adminGet<{ items: TrendItem[] }>('/trends?days=7').catch(() => ({ items: [] })),
    adminGet<LowResin[]>('/low-resins').catch(() => []),
  ]);
  const threshold = Number(
    settings.find((x) => x.key === 'inventory.low_stock_threshold')?.value ?? 3,
  );
  const low = stock
    .filter((r) => r.availability === 'in_stock' && r.onHand - r.reserved <= threshold)
    .slice(0, 6);
  const c = s.launchChecklist;
  const todo = c.placeholderProducts + c.placeholderCategories + c.placeholderPublishedPages;
  return (
    <>
      <PageHeader
        title="Pulpit"
        description="Stan sklepu w skrócie."
        actions={
          <LinkButton href="/products/new">
            <Plus size={16} aria-hidden /> Nowy produkt
          </LinkButton>
        }
      />
      <div className="grid gap-6">
        <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat label="Zamówienia dziś" value={at.ordersToday} />
          <Stat label="Opłacone (7 dni)" value={at.paid7d} />
          <Stat
            label="Sprzedaż PLN (7 dni)"
            value={pln(at.revenue7dMinor)}
            hint="brutto, wg daty opłacenia"
          />
          <Stat label="Otwarte zadania" value={at.openTasks} hint="niezgodności, spory, EPR" />
        </section>
        <Card title="Do zrobienia">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <Todo href="/production" label="Pozycje do produkcji" count={at.toProduce} />
            <Todo href="/production/pick" label="Gotowe do wysyłki" count={at.readyToShip} />
            <Todo href="/tickets" label="Otwarte zgłoszenia" count={at.openTickets} />
            <Todo href="/returns" label="Zwroty w drodze" count={at.pendingReturns} />
            <Todo href="/returns" label="Reklamacje do decyzji" count={at.openClaims} />
            <Todo
              href="/stock-alerts"
              label="Klienci czekający na produkt"
              count={at.stockAlertsWaiting}
            />
          </div>
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            title="Trendujące produkty"
            description="Ostatnie 7 dni względem poprzednich 7."
            actions={
              <a href="/trends" className="text-ink-muted text-xs">
                Wszystkie →
              </a>
            }
          >
            {trends.items.length === 0 ? (
              <p className="text-ink-muted text-sm">Brak ruchu w ostatnich 7 dniach.</p>
            ) : (
              <ol className="divide-line divide-y text-sm">
                {trends.items.slice(0, 5).map((t) => (
                  <li key={t.productId} className="flex items-center justify-between gap-3 py-2">
                    <a href={`/products/${t.productId}`} className="min-w-0 truncate">
                      {t.name}
                    </a>
                    <span className="text-ink-muted flex shrink-0 items-center gap-2 text-xs">
                      <span className="tabular">
                        {t.views} wyśw. · {t.units} szt.
                      </span>
                      <TrendBadge item={t} />
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card
            title="Żywica do zamówienia"
            description="Stan poniżej progu alarmu."
            actions={
              <a href="/production/catalog" className="text-ink-muted text-xs">
                Drukarki i żywice →
              </a>
            }
          >
            {lowResins.length === 0 ? (
              <p className="text-ink-muted text-sm">Zapas żywic w porządku.</p>
            ) : (
              <ul className="divide-line divide-y text-sm">
                {lowResins.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-1">
                    <span className="min-w-0">
                      {r.brand} {r.name} <Pill tone="danger">{r.stockMl} ml</Pill>
                    </span>
                    {r.buyUrl ? (
                      <ExternalAnchor href={r.buyUrl} label={r.supplier || 'Zamów'} />
                    ) : (
                      <a href="/production/catalog" className="text-ink-muted text-xs underline">
                        dodaj link do sklepu
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat label="Produkty" value={s.products} />
          <Stat label="Kategorie" value={s.categories} />
          <Stat label="Sztuk na stanie" value={s.stock.onHand} />
          <Stat label="Zarezerwowane" value={s.stock.reserved} hint="Koszyki w trakcie płatności" />
        </section>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            title="Niski stan"
            description={`Dostępne ≤ ${threshold} szt.`}
            actions={
              <a href="/stock?low=1" className="text-ink-muted text-xs">
                Magazyn →
              </a>
            }
          >
            {low.length === 0 ? (
              <p className="text-ink-muted text-sm">Wszystko w porządku.</p>
            ) : (
              <ul className="divide-line divide-y text-sm">
                {low.map((r) => (
                  <li key={r.variantId} className="flex justify-between gap-3 py-2">
                    <a href={`/products/${r.productId}?tab=variants`}>
                      {r.name} <span className="text-ink-muted font-mono text-xs">{r.sku}</span>
                    </a>
                    <Pill tone="warn">{r.onHand - r.reserved} szt.</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title="Lista startowa"
            actions={
              <a href="/checklist" className="text-ink-muted text-xs">
                Szczegóły →
              </a>
            }
          >
            <p className="text-sm">
              {todo === 0
                ? 'Treści gotowe do startu.'
                : `${todo} pozycji z treścią demonstracyjną do zastąpienia.`}
            </p>
            <div className="bg-tile mt-4 h-1.5 overflow-hidden rounded-full">
              <div
                className="bg-success h-full"
                style={{ width: `${Math.max(4, 100 - Math.min(100, todo * 5))}%` }}
              />
            </div>
          </Card>
        </div>
        <Card
          title="Ostatnie zmiany"
          actions={
            <a href="/audit" className="text-ink-muted text-xs">
              Dziennik →
            </a>
          }
        >
          <ul className="divide-line divide-y text-sm">
            {audit.items.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-3 py-2">
                <span>
                  <span className="font-mono text-xs">{i.action}</span>{' '}
                  <span className="text-ink-muted text-xs">· {i.actorId}</span>
                </span>
                <span className="text-ink-muted text-xs">
                  {new Date(i.at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
