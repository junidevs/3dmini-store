import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { EmptyState, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt } from '../../lib/format';
import { releaseWaitlist } from '../launch-actions';

export const metadata = { title: 'Powiadomienia o dostępności' };

interface Row {
  productId: string;
  name: string;
  kind: 'back_in_stock' | 'drop';
  waiting: number;
  notified: number;
  oldest: string | null;
}

/** Back-in-stock sign-ups and drop waitlists; the worker e-mails them automatically. */
export default async function StockAlertsPage() {
  await connection();
  const rows = await adminGet<Row[]>('/stock-alerts');
  return (
    <>
      <PageHeader
        title="Powiadomienia o dostępności"
        description="Klienci czekający na produkt lub drop. E-maile wychodzą automatycznie co 5 minut, gdy produkt jest dostępny; przy dropie możesz wysłać je ręcznie w chwili startu."
      />
      {rows.length === 0 ? (
        <EmptyState title="Nikt jeszcze nie czeka" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Produkt</Th>
              <Th>Rodzaj</Th>
              <Th className="text-right">Czeka</Th>
              <Th className="text-right">Powiadomieni</Th>
              <Th>Najstarszy zapis</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.productId}-${r.kind}`}>
                <Td>
                  <a
                    href={`/products/${r.productId}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {r.name}
                  </a>
                </Td>
                <Td>
                  <Pill tone={r.kind === 'drop' ? 'warn' : 'demo'}>
                    {r.kind === 'drop' ? 'lista na drop' : 'powrót na stan'}
                  </Pill>
                </Td>
                <Td className="text-right">{r.waiting}</Td>
                <Td className="text-right">{r.notified}</Td>
                <Td>{dt(r.oldest)}</Td>
                <Td>
                  {r.waiting > 0 ? (
                    <ActionForm
                      action={releaseWaitlist}
                      inline
                      submitLabel="Wyślij teraz"
                      submitVariant="secondary"
                      confirmMessage={`Wysłać ${r.waiting} e-maili teraz? Produkt musi być już opublikowany.`}
                    >
                      <input type="hidden" name="productId" value={r.productId} />
                    </ActionForm>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
