import { connection } from 'next/server';
import { EmptyState, Input, PageHeader, Pill, Select, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { ORDER_STATUS_PL, PAYMENT_PL, dt, pln, statusTone } from '../../lib/format';

export const metadata = { title: 'Zamówienia' };

interface OrderRow {
  id: string;
  number: string;
  email: string;
  status: string;
  totalMinor: number;
  currency: string;
  paymentMethod: string;
  shippingMethod: string;
  createdAt: string;
  items: number;
}

const PAGE = 50;
const FILTERS = [
  'pending_payment',
  'awaiting_cod',
  'paid',
  'in_progress',
  'partially_shipped',
  'shipped',
  'delivered',
  'cancelled',
  'return_requested',
  'refunded',
];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const qs = new URLSearchParams({ limit: String(PAGE), offset: String((page - 1) * PAGE) });
  if (sp.status && FILTERS.includes(sp.status)) qs.set('status', sp.status);
  if (sp.q) qs.set('q', sp.q.slice(0, 100));
  const data = await adminGet<{ items: OrderRow[]; total: number }>(`/orders?${qs.toString()}`);
  const pages = Math.max(1, Math.ceil(data.total / PAGE));
  const link = (p: number) => {
    const n = new URLSearchParams();
    if (sp.status) n.set('status', sp.status);
    if (sp.q) n.set('q', sp.q);
    n.set('page', String(p));
    return `/orders?${n.toString()}`;
  };
  return (
    <>
      <PageHeader
        title="Zamówienia"
        description={`${data.total} zamówień. Kliknij numer, aby zarządzać pozycjami, wysyłką i zwrotami.`}
      />
      <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
        <Input name="q" defaultValue={sp.q ?? ''} placeholder="Numer lub e-mail" className="w-64" />
        <Select name="status" defaultValue={sp.status ?? ''} className="w-56">
          <option value="">Wszystkie statusy</option>
          {FILTERS.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_PL[s] ?? s}
            </option>
          ))}
        </Select>
        <button
          type="submit"
          className="border-line bg-surface hover:bg-tile rounded-pill h-10 border px-4 text-sm"
        >
          Filtruj
        </button>
      </form>
      {data.items.length === 0 ? (
        <EmptyState title="Brak zamówień">
          Złóż testowe zamówienie w sklepie (http://localhost:3000), aby zobaczyć je tutaj.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Numer</Th>
              <Th>Data</Th>
              <Th>Klient</Th>
              <Th>Status</Th>
              <Th>Płatność</Th>
              <Th className="text-right">Szt.</Th>
              <Th className="text-right">Wartość</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((o) => (
              <tr key={o.id} className="hover:bg-tile/50">
                <Td>
                  <a
                    href={`/orders/${o.id}`}
                    className="font-mono font-medium underline-offset-4 hover:underline"
                  >
                    {o.number}
                  </a>
                </Td>
                <Td className="text-ink-muted">{dt(o.createdAt)}</Td>
                <Td>{o.email}</Td>
                <Td>
                  <Pill tone={statusTone(o.status)}>{ORDER_STATUS_PL[o.status] ?? o.status}</Pill>
                </Td>
                <Td className="text-ink-muted">{PAYMENT_PL[o.paymentMethod] ?? o.paymentMethod}</Td>
                <Td className="text-right">{o.items}</Td>
                <Td className="text-right">{pln(o.totalMinor, o.currency)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {pages > 1 ? (
        <nav aria-label="Strony" className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 ? <a href={link(page - 1)}>← Poprzednia</a> : null}
          <span className="text-ink-muted">
            {page} / {pages}
          </span>
          {page < pages ? <a href={link(page + 1)}>Następna →</a> : null}
        </nav>
      ) : null}
    </>
  );
}
