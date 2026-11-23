import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import {
  Card,
  DatePicker,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Pill,
  Select,
  Table,
  Td,
  Textarea,
  Th,
} from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt, pln } from '../../lib/format';
import { importPayout } from '../launch-actions';

export const metadata = { title: 'Uzgadnianie płatności' };

interface Payout {
  id: string;
  provider: string;
  reference: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  paidOn: string;
  status: string;
  items: number;
  unmatched: number;
}

const PROVIDER_PL: Record<string, string> = {
  stripe: 'Stripe',
  cod: 'Pobrania (przewoźnik)',
  simulator: 'Symulator',
};

/**
 * Reconciliation (MASTER_PROMPT <finance>): Stripe payout reports and carrier COD payout reports
 * matched against what each order should bring. Mismatches become tasks.
 */
export default async function ReconciliationPage() {
  await connection();
  const payouts = await adminGet<Payout[]>('/payouts');
  return (
    <>
      <PageHeader
        title="Uzgadnianie płatności"
        description="Import raportu wypłaty (Stripe lub pobrania od przewoźnika). Każdy wiersz jest porównywany z zamówieniem; różnice trafiają do Zadań."
      />
      <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
        <section className="grid content-start gap-3">
          {payouts.length === 0 ? (
            <EmptyState title="Brak zaimportowanych wypłat" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th>Źródło</Th>
                  <Th>Referencja</Th>
                  <Th className="text-right">Netto</Th>
                  <Th className="text-right">Opłaty</Th>
                  <Th>Wiersze</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <Td>{dt(p.paidOn, false)}</Td>
                    <Td>{PROVIDER_PL[p.provider] ?? p.provider}</Td>
                    <Td className="font-mono text-xs">{p.reference}</Td>
                    <Td className="text-right">{pln(p.amountMinor, p.currency)}</Td>
                    <Td className="text-right">{pln(p.feeMinor, p.currency)}</Td>
                    <Td>{p.items}</Td>
                    <Td>
                      {p.unmatched > 0 ? (
                        <a href="/tasks">
                          <Pill tone="danger">{p.unmatched} do sprawdzenia</Pill>
                        </a>
                      ) : (
                        <Pill tone="active">zgodne</Pill>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
        <Card
          title="Importuj wypłatę"
          description="Kolumny CSV: order_number, type (charge / refund / dispute / cod), gross, fee. Przecinek lub średnik."
        >
          <ActionForm action={importPayout} submitLabel="Importuj i uzgodnij" resetOnSuccess>
            <Field label="Źródło">
              <Select name="provider" defaultValue="stripe">
                <option value="stripe">Stripe</option>
                <option value="cod">Pobrania (przewoźnik)</option>
                <option value="simulator">Symulator (test)</option>
              </Select>
            </Field>
            <Field
              label="Referencja wypłaty"
              hint="Np. po_1Q… ze Stripe lub numer raportu Furgonetki."
            >
              <Input name="reference" required minLength={2} maxLength={80} />
            </Field>
            <Field label="Data wypłaty">
              <DatePicker name="paidOn" required />
            </Field>
            <Field label="Dodatkowa opłata za wypłatę (PLN)">
              <Input name="fee" inputMode="decimal" placeholder="0,00" />
            </Field>
            <Field label="Plik CSV">
              <Input name="file" type="file" accept=".csv,text/csv" className="py-1.5" />
            </Field>
            <Field label="…albo wklej CSV">
              <Textarea
                name="csv"
                rows={5}
                placeholder={'order_number,type,gross,fee\n3DM-2026-1001,charge,129.00,2.10'}
                className="font-mono text-xs"
              />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
