import { connection } from 'next/server';
import { EmptyState, Input, PageHeader, Pill, Stat, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt, pln } from '../../lib/format';

export const metadata = { title: 'Klienci' };

interface CustomerRow {
  email: string;
  orders: number;
  totalMinor: number;
  currency: string;
  lastOrderAt: string;
  account: boolean;
  marketing: boolean | null;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const q = sp.q?.slice(0, 100) ?? '';
  const data = await adminGet<{ items: CustomerRow[]; accounts: number }>(
    `/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`,
  );
  const repeat = data.items.filter((c) => c.orders > 1).length;
  const marketing = data.items.filter((c) => c.marketing).length;
  return (
    <>
      <PageHeader
        title="Klienci"
        description="Kupujący zgrupowani po adresie e-mail (goście i konta). Zgoda marketingowa z ostatnich zamówień."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Kupujący" value={data.items.length} />
        <Stat label="Konta" value={data.accounts} />
        <Stat label="Powracający" value={repeat} />
        <Stat label="Zgoda marketingowa" value={marketing} />
      </div>
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Szukaj po e-mailu" className="w-72" />
        <button
          type="submit"
          className="border-line bg-surface hover:bg-tile rounded-pill h-10 border px-4 text-sm"
        >
          Szukaj
        </button>
      </form>
      {data.items.length === 0 ? (
        <EmptyState title="Brak klientów" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>E-mail</Th>
              <Th className="text-right">Zamówienia</Th>
              <Th className="text-right">Wartość</Th>
              <Th>Ostatnie</Th>
              <Th>Konto</Th>
              <Th>Marketing</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((c) => (
              <tr key={c.email}>
                <Td>
                  <a
                    href={`/orders?q=${encodeURIComponent(c.email)}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {c.email}
                  </a>
                </Td>
                <Td className="text-right">{c.orders}</Td>
                <Td className="text-right">{pln(c.totalMinor, c.currency)}</Td>
                <Td className="text-ink-muted">{dt(c.lastOrderAt, false)}</Td>
                <Td>
                  {c.account ? <Pill tone="active">konto</Pill> : <Pill tone="draft">gość</Pill>}
                </Td>
                <Td>
                  {c.marketing ? (
                    <Pill tone="active">tak</Pill>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
