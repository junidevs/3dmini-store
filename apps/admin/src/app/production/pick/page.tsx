import { connection } from 'next/server';
import { PrintButton } from '../../../components/print-button';
import { EmptyState, PageHeader, Table, Td, Th } from '../../../components/ui';
import { adminGet } from '../../../lib/api';
import { ProductionTabs } from '../tabs';

export const metadata = { title: 'Lista kompletacji' };

interface Row {
  lineId: string;
  number: string;
  name: string;
  sku: string;
  quantity: number;
  status: string;
}

/** Pick list: everything in packing, summed per SKU, then per order (print and tick off). */
export default async function PickListPage() {
  await connection();
  const rows = (await adminGet<Row[]>('/production')).filter((r) => r.status === 'packing');
  const bySku = new Map<string, { name: string; qty: number; orders: string[] }>();
  for (const r of rows) {
    const e = bySku.get(r.sku) ?? { name: r.name, qty: 0, orders: [] };
    e.qty += r.quantity;
    e.orders.push(r.number);
    bySku.set(r.sku, e);
  }
  return (
    <>
      <PageHeader
        title="Produkcja"
        description="Lista kompletacji pozycji w pakowaniu, zsumowana po SKU."
        actions={<PrintButton />}
      />
      <ProductionTabs current="/production/pick" />
      {bySku.size === 0 ? (
        <EmptyState title="Nic nie czeka na pakowanie" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>✓</Th>
              <Th>SKU</Th>
              <Th>Produkt</Th>
              <Th className="text-right">Szt.</Th>
              <Th>Zamówienia</Th>
            </tr>
          </thead>
          <tbody>
            {[...bySku.entries()].map(([sku, e]) => (
              <tr key={sku}>
                <Td>☐</Td>
                <Td className="font-mono text-xs">{sku}</Td>
                <Td>{e.name}</Td>
                <Td className="text-right">{e.qty}</Td>
                <Td className="font-mono text-xs">{[...new Set(e.orders)].join(', ')}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
