import { STOCK_REASON_CODES } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Input, PageHeader, Pill, Select, Table, Td, Th } from '../../components/ui';
import { type AdminSetting, adminGet } from '../../lib/api';
import { adjustStock } from '../products/actions';

export const metadata = { title: 'Magazyn' };

interface StockRow {
  variantId: string;
  productId: string;
  sku: string;
  scaleMm: number;
  finish: string;
  name: string | null;
  status: string;
  availability: string;
  onHand: number;
  reserved: number;
}

const REASON_PL: Record<string, string> = {
  received: 'Przyjęcie',
  correction: 'Korekta',
  damaged: 'Uszkodzenie',
  returned: 'Zwrot',
  production: 'Produkcja',
  other: 'Inne',
};

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ low?: string }>;
}) {
  await connection();
  const [rows, settings, sp] = await Promise.all([
    adminGet<StockRow[]>('/stock'),
    adminGet<AdminSetting[]>('/settings'),
    searchParams,
  ]);
  const threshold = Number(
    settings.find((s) => s.key === 'inventory.low_stock_threshold')?.value ?? 3,
  );
  const shown = sp.low
    ? rows.filter((r) => r.onHand - r.reserved <= threshold && r.availability === 'in_stock')
    : rows;
  return (
    <>
      <PageHeader
        title="Magazyn"
        description={`Stany wszystkich wariantów. Każda zmiana ma kod przyczyny i trafia do historii ruchów. Niski stan: ≤ ${threshold} szt. (ustawienie inventory.low_stock_threshold).`}
        actions={
          <a
            href={sp.low ? '/stock' : '/stock?low=1'}
            className="border-line bg-surface rounded-pill inline-flex h-10 items-center border px-4 text-sm"
          >
            {sp.low ? 'Pokaż wszystko' : 'Tylko niski stan'}
          </a>
        }
      />
      <Table>
        <thead>
          <tr>
            <Th>Wariant</Th>
            <Th className="text-right">Na stanie</Th>
            <Th className="text-right">Zarezerw.</Th>
            <Th className="text-right">Dostępne</Th>
            <Th>Zmiana stanu</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const available = r.onHand - r.reserved;
            const low = available <= threshold && r.availability === 'in_stock';
            return (
              <tr key={r.variantId}>
                <Td>
                  <a href={`/products/${r.productId}?tab=variants`} className="font-medium">
                    {r.name ?? r.sku}
                  </a>
                  <div className="text-ink-muted font-mono text-xs">
                    {r.sku} · {r.scaleMm} mm · {r.finish === 'painted' ? 'malowana' : 'surowa'}
                  </div>
                </Td>
                <Td className="text-right">{r.onHand}</Td>
                <Td className="text-ink-muted text-right">{r.reserved}</Td>
                <Td className="text-right">
                  {low ? <Pill tone="warn">{available}</Pill> : available}
                </Td>
                <Td>
                  <ActionForm
                    action={adjustStock.bind(null, r.productId, r.variantId)}
                    submitLabel="OK"
                    resetOnSuccess
                    inline
                  >
                    <Input
                      name="delta"
                      type="number"
                      required
                      placeholder="+/-"
                      className="w-20"
                      aria-label="Ilość"
                    />
                    <Select name="reason" className="w-36" aria-label="Powód">
                      {STOCK_REASON_CODES.map((c) => (
                        <option key={c} value={c}>
                          {REASON_PL[c]}
                        </option>
                      ))}
                    </Select>
                  </ActionForm>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}
