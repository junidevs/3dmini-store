import { connection } from 'next/server';
import { Card, EmptyState, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt } from '../../lib/format';

export const metadata = { title: 'Harmonogram' };

interface Schedules {
  jobs: { name: string; cron: string; label: string; last: string | null; state: string | null }[];
  products: {
    id: string;
    name: string;
    type: string;
    publishAt: string | null;
    unpublishAt: string | null;
    status: string;
  }[];
  categories: { id: string; key: string; publishAt: string | null; unpublishAt: string | null }[];
  coupons: { code: string; startsAt: string | null; endsAt: string | null; active: boolean }[];
}

const CRON_PL: Record<string, string> = {
  '* * * * *': 'co minutę',
  '*/5 * * * *': 'co 5 minut',
  '30 6 * * *': 'codziennie 6:30',
  '17 3 * * *': 'codziennie 3:17',
  '0 7 * * 1': 'w poniedziałki 7:00',
  '0 6 1 * *': '1. dnia miesiąca 6:00',
};

/**
 * Flags and schedules (S10): upcoming publish windows (drops, pre-orders), category and coupon
 * windows, and the background jobs with their last run. Windows are edited on each item.
 */
export default async function SchedulesPage() {
  await connection();
  const s = await adminGet<Schedules>('/schedules');
  return (
    <>
      <PageHeader
        title="Harmonogram"
        description="Co i kiedy zmieni się samo: publikacje i dropy, okna kategorii i kuponów, zadania w tle (czas warszawski)."
      />
      <div className="grid gap-6">
        <Card
          title="Publikacje i dropy"
          description="Daty ustawisz w edycji produktu (Publikacja od / do)."
        >
          {s.products.length === 0 ? (
            <EmptyState title="Brak zaplanowanych publikacji" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Produkt</Th>
                  <Th>Rodzaj</Th>
                  <Th>Start</Th>
                  <Th>Koniec</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {s.products.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      <a href={`/products/${p.id}`} className="underline-offset-4 hover:underline">
                        {p.name}
                      </a>
                    </Td>
                    <Td>{p.type === 'limited' ? <Pill tone="warn">drop</Pill> : p.type}</Td>
                    <Td>{dt(p.publishAt)}</Td>
                    <Td>{dt(p.unpublishAt)}</Td>
                    <Td>
                      <Pill tone={p.status === 'active' ? 'active' : 'draft'}>{p.status}</Pill>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Kategorie">
            {s.categories.length === 0 ? (
              <p className="text-ink-muted text-sm">Brak okien publikacji.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {s.categories.map((c) => (
                  <li key={c.id}>
                    <a href={`/categories/${c.id}`} className="font-mono">
                      {c.key}
                    </a>{' '}
                    · {dt(c.publishAt)} → {dt(c.unpublishAt)}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Kupony">
            {s.coupons.length === 0 ? (
              <p className="text-ink-muted text-sm">Brak kuponów z przyszłym oknem.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {s.coupons.map((c) => (
                  <li key={c.code}>
                    <span className="font-mono">{c.code}</span> · {dt(c.startsAt)} → {dt(c.endsAt)}{' '}
                    {c.active ? null : <Pill tone="draft">wyłączony</Pill>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Zadania w tle" description="Uruchamiane przez worker (pg-boss).">
          <Table>
            <thead>
              <tr>
                <Th>Zadanie</Th>
                <Th>Kiedy</Th>
                <Th>Ostatnio zakończone</Th>
                <Th>Stan</Th>
              </tr>
            </thead>
            <tbody>
              {s.jobs.map((j) => (
                <tr key={j.name}>
                  <Td>
                    {j.label}
                    <span className="text-ink-muted block font-mono text-[11px]">{j.name}</span>
                  </Td>
                  <Td>{CRON_PL[j.cron] ?? j.cron}</Td>
                  <Td>{dt(j.last)}</Td>
                  <Td>
                    {j.state ? (
                      <Pill tone={j.state === 'failed' ? 'danger' : 'active'}>{j.state}</Pill>
                    ) : (
                      '—'
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
