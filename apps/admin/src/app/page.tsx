import { Plus } from 'lucide-react';
import { connection } from 'next/server';
import { Card, LinkButton, PageHeader, Pill, Stat } from '../components/ui';
import { type AdminSetting, type AuditItem, type Summary, adminGet } from '../lib/api';

interface StockRow {
  variantId: string;
  productId: string;
  sku: string;
  name: string | null;
  availability: string;
  onHand: number;
  reserved: number;
}

export default async function Dashboard() {
  await connection();
  const [s, audit, stock, settings] = await Promise.all([
    adminGet<Summary>('/summary'),
    adminGet<{ items: AuditItem[] }>('/audit?limit=8'),
    adminGet<StockRow[]>('/stock'),
    adminGet<AdminSetting[]>('/settings'),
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
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
