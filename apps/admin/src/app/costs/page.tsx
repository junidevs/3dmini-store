import { formatMoneyInput } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { EmptyState, Field, Input, PageHeader, Stat, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { pln } from '../../lib/format';
import { saveCost } from '../ops-actions';

export const metadata = { title: 'Koszty i marże' };

interface CostInput {
  resinMl: number;
  resinPricePerLiterMinor: number;
  printMinutes: number;
  machineRatePerHourMinor: number;
  failurePct: number;
  paintingMinutes: number;
  paintingRatePerHourMinor: number;
  packagingMinor: number;
  otherMinor: number;
}

interface CostRow {
  variantId: string;
  productId: string;
  sku: string;
  name: string | null;
  scaleMm: number;
  finish: string;
  pricePln: number | null;
  cost: CostInput | null;
  onHand: number | null;
  unitCostMinor: number | null;
  netPriceMinor: number | null;
  marginMinor: number | null;
  marginPct: number | null;
  stockValueMinor: number | null;
}

/** Defaults for a new cost card (owner-editable; nothing here is a real business number). */
const DEFAULTS: CostInput = {
  resinMl: 0,
  resinPricePerLiterMinor: 0,
  printMinutes: 0,
  machineRatePerHourMinor: 0,
  failurePct: 10,
  paintingMinutes: 0,
  paintingRatePerHourMinor: 0,
  packagingMinor: 0,
  otherMinor: 0,
};

function CostForm({ row }: { row: CostRow }) {
  const c = row.cost ?? DEFAULTS;
  return (
    <ActionForm action={saveCost} submitLabel="Zapisz koszt">
      <input type="hidden" name="variantId" value={row.variantId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Żywica (ml)">
          <Input name="resinMl" type="number" min={0} defaultValue={c.resinMl} />
        </Field>
        <Field label="Cena żywicy / l (PLN)">
          <Input
            name="resinPricePerLiter"
            inputMode="decimal"
            defaultValue={formatMoneyInput(c.resinPricePerLiterMinor)}
          />
        </Field>
        <Field label="Odrzuty (%)">
          <Input name="failurePct" type="number" min={0} max={90} defaultValue={c.failurePct} />
        </Field>
        <Field label="Czas druku (min)">
          <Input name="printMinutes" type="number" min={0} defaultValue={c.printMinutes} />
        </Field>
        <Field label="Stawka maszyny / h (PLN)">
          <Input
            name="machineRatePerHour"
            inputMode="decimal"
            defaultValue={formatMoneyInput(c.machineRatePerHourMinor)}
          />
        </Field>
        <Field label="Opakowanie (PLN)">
          <Input
            name="packaging"
            inputMode="decimal"
            defaultValue={formatMoneyInput(c.packagingMinor)}
          />
        </Field>
        <Field label="Malowanie (min)">
          <Input name="paintingMinutes" type="number" min={0} defaultValue={c.paintingMinutes} />
        </Field>
        <Field label="Stawka malowania / h (PLN)">
          <Input
            name="paintingRatePerHour"
            inputMode="decimal"
            defaultValue={formatMoneyInput(c.paintingRatePerHourMinor)}
          />
        </Field>
        <Field label="Inne (PLN)">
          <Input name="other" inputMode="decimal" defaultValue={formatMoneyInput(c.otherMinor)} />
        </Field>
      </div>
    </ActionForm>
  );
}

export default async function CostsPage() {
  await connection();
  const rows = await adminGet<CostRow[]>('/costs');
  const costed = rows.filter((r) => r.unitCostMinor !== null);
  const stockValue = costed.reduce((a, r) => a + (r.stockValueMinor ?? 0), 0);
  const avgMargin = costed.length
    ? Math.round((costed.reduce((a, r) => a + (r.marginPct ?? 0), 0) / costed.length) * 10) / 10
    : null;
  return (
    <>
      <PageHeader
        title="Koszty i marże"
        description="Koszt jednostkowy = żywica + czas maszyny + odrzuty + malowanie + opakowanie + inne. Marża liczona od ceny netto PLN (VAT 23%). Widoczne tylko dla właściciela."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Warianty z kosztem" value={`${costed.length} / ${rows.length}`} />
        <Stat label="Średnia marża" value={avgMargin === null ? '—' : `${avgMargin}%`} />
        <Stat label="Wartość magazynu (koszt)" value={pln(stockValue)} />
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Brak wariantów" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Wariant</Th>
              <Th className="text-right">Cena brutto</Th>
              <Th className="text-right">Netto</Th>
              <Th className="text-right">Koszt</Th>
              <Th className="text-right">Marża</Th>
              <Th className="text-right">Stan</Th>
              <Th>Kalkulacja</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.variantId} className="align-top">
                <Td>
                  <a href={`/products/${r.productId}?tab=variants`} className="font-medium">
                    {r.name ?? r.sku}
                  </a>
                  <p className="text-ink-muted font-mono text-xs">
                    {r.sku} · {r.scaleMm} mm · {r.finish === 'painted' ? 'malowana' : 'surowa'}
                  </p>
                </Td>
                <Td className="text-right">{pln(r.pricePln)}</Td>
                <Td className="text-right">{pln(r.netPriceMinor)}</Td>
                <Td className="text-right">{pln(r.unitCostMinor)}</Td>
                <Td
                  className={`text-right ${r.marginPct !== null && r.marginPct < 30 ? 'text-danger' : ''}`}
                >
                  {r.marginMinor === null ? '—' : `${pln(r.marginMinor)} (${r.marginPct}%)`}
                </Td>
                <Td className="text-right">{r.onHand ?? 0}</Td>
                <Td>
                  <details>
                    <summary className="cursor-pointer text-sm">
                      {r.cost ? 'Edytuj' : 'Dodaj'}
                    </summary>
                    <div className="bg-bg border-line mt-3 min-w-[560px] rounded-md border p-4">
                      <CostForm row={r} />
                    </div>
                  </details>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
