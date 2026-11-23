import { connection } from 'next/server';
import { Card, EmptyState, Input, PageHeader, Stat, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { PAYMENT_PL, dt, pln } from '../../lib/format';

export const metadata = { title: 'Finanse' };

interface FinanceReport {
  month: string;
  byCurrency: {
    currency: string;
    country: string;
    orders: number;
    grossMinor: number;
    vatMinor: number;
    shippingMinor: number;
  }[];
  byRate: { currency: string; rateBp: number; grossMinor: number; vatMinor: number }[];
  refunds: {
    number: string;
    amountMinor: number;
    currency: string;
    reason: string;
    createdAt: string;
  }[];
  cod: { number: string; amountMinor: number; status: string }[];
  orders: {
    number: string;
    paidAt: string;
    email: string;
    country: string;
    currency: string;
    totalMinor: number;
    vatMinor: number;
    paymentMethod: string;
    status: string;
  }[];
  packagingByCountry: Record<string, Record<string, number>>;
}

function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')?.value}-${parts.find((p) => p.type === 'month')?.value}`;
}

/** Monthly accountant pack: sales by currency/country, VAT by rate, refunds, COD, EPR packaging. */
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : currentMonth();
  const r = await adminGet<FinanceReport>(`/finance/${month}`);
  const gross = r.byCurrency
    .filter((c) => c.currency === 'PLN')
    .reduce((a, c) => a + c.grossMinor, 0);
  const vat = r.byCurrency.filter((c) => c.currency === 'PLN').reduce((a, c) => a + c.vatMinor, 0);
  const refunded = r.refunds
    .filter((x) => x.currency === 'PLN')
    .reduce((a, x) => a + x.amountMinor, 0);
  return (
    <>
      <PageHeader
        title="Finanse"
        description="Raport miesięczny wg daty opłacenia. Pliki CSV (UTF-8 z BOM, ochrona przed formułami) do wysłania księgowej; paczka jest też wysyłana automatycznie 1. dnia miesiąca na adres z ustawienia finance.accountant_email."
        actions={
          <form className="flex items-center gap-2">
            <Input
              type="month"
              name="month"
              defaultValue={month}
              className="w-44"
              aria-label="Miesiąc"
            />
            <button
              type="submit"
              className="border-line bg-surface hover:bg-tile rounded-pill h-10 border px-4 text-sm"
            >
              Pokaż
            </button>
          </form>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Sprzedaż brutto (PLN)" value={pln(gross)} />
        <Stat label="VAT należny (PLN)" value={pln(vat)} />
        <Stat label="Zwroty (PLN)" value={pln(refunded)} />
        <Stat label="Zamówienia opłacone" value={r.orders.length} />
      </div>
      <div className="mb-6 flex flex-wrap gap-2">
        {['orders.csv', 'vat.csv', 'refunds.csv', 'packaging.csv'].map((f) => (
          <a
            key={f}
            href={`/api/finance/${month}/${f}`}
            className="border-line bg-surface hover:bg-tile rounded-pill inline-flex h-9 items-center border px-4 font-mono text-xs"
          >
            ↓ {month}-{f}
          </a>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card
          title="VAT wg stawki (produkty)"
          description="Dostawa i pobranie są w zestawieniu wg kraju."
        >
          {r.byRate.length === 0 ? (
            <p className="text-ink-muted text-sm">Brak sprzedaży w tym miesiącu.</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Stawka</Th>
                  <Th className="text-right">Brutto</Th>
                  <Th className="text-right">VAT</Th>
                  <Th className="text-right">Netto</Th>
                </tr>
              </thead>
              <tbody>
                {r.byRate.map((x) => (
                  <tr key={`${x.currency}-${x.rateBp}`}>
                    <Td>
                      {x.rateBp / 100}% <span className="text-ink-muted text-xs">{x.currency}</span>
                    </Td>
                    <Td className="text-right">{pln(x.grossMinor, x.currency)}</Td>
                    <Td className="text-right">{pln(x.vatMinor, x.currency)}</Td>
                    <Td className="text-right">{pln(x.grossMinor - x.vatMinor, x.currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card title="Sprzedaż wg kraju">
          {r.byCurrency.length === 0 ? (
            <p className="text-ink-muted text-sm">Brak danych.</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Kraj</Th>
                  <Th className="text-right">Zam.</Th>
                  <Th className="text-right">Brutto</Th>
                  <Th className="text-right">Dostawa</Th>
                </tr>
              </thead>
              <tbody>
                {r.byCurrency.map((x) => (
                  <tr key={`${x.currency}-${x.country}`}>
                    <Td>
                      {x.country} <span className="text-ink-muted text-xs">{x.currency}</span>
                    </Td>
                    <Td className="text-right">{x.orders}</Td>
                    <Td className="text-right">{pln(x.grossMinor, x.currency)}</Td>
                    <Td className="text-right">{pln(x.shippingMinor, x.currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card
          title="Opakowania (BDO / EPR)"
          description="Masa materiałów opakowaniowych wg kraju wysyłki."
        >
          {Object.keys(r.packagingByCountry).length === 0 ? (
            <p className="text-ink-muted text-sm">Brak przesyłek z deklaracją opakowań.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {Object.entries(r.packagingByCountry).flatMap(([country, mats]) =>
                Object.entries(mats).map(([m, g]) => (
                  <li key={`${country}-${m}`} className="flex justify-between">
                    <span>
                      {country} · {m}
                    </span>
                    <span className="tabular">{g} g</span>
                  </li>
                )),
              )}
            </ul>
          )}
        </Card>
        <Card title="Zwroty środków">
          {r.refunds.length === 0 ? (
            <p className="text-ink-muted text-sm">Brak zwrotów.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {r.refunds.map((x) => (
                <li key={`${x.number}-${x.createdAt}`} className="flex justify-between gap-2">
                  <span>
                    <span className="font-mono">{x.number}</span> · {x.reason}
                  </span>
                  <span className="tabular">−{pln(x.amountMinor, x.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <h2 className="mt-8 mb-3 text-base font-medium">Zamówienia opłacone w {month}</h2>
      {r.orders.length === 0 ? (
        <EmptyState title="Brak opłaconych zamówień" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Numer</Th>
              <Th>Opłacone</Th>
              <Th>Kraj</Th>
              <Th>Płatność</Th>
              <Th className="text-right">VAT</Th>
              <Th className="text-right">Brutto</Th>
            </tr>
          </thead>
          <tbody>
            {r.orders.map((o) => (
              <tr key={o.number}>
                <Td className="font-mono">{o.number}</Td>
                <Td className="text-ink-muted">{dt(o.paidAt)}</Td>
                <Td>{o.country}</Td>
                <Td>{PAYMENT_PL[o.paymentMethod] ?? o.paymentMethod}</Td>
                <Td className="text-right">{pln(o.vatMinor, o.currency)}</Td>
                <Td className="text-right">{pln(o.totalMinor, o.currency)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
