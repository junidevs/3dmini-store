import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import {
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Pill,
  Select,
  Stat,
  Table,
  Td,
  Th,
} from '../../components/ui';
import { adminGet } from '../../lib/api';
import { pln } from '../../lib/format';
import { deleteCostEntry, saveCostEntry } from '../launch-actions';

export const metadata = { title: 'Koszty usług' };

interface Dashboard {
  cap: Partial<Record<string, number>>;
  entries: {
    month: string;
    service: string;
    amountMinor: number;
    currency: string;
    note: string;
  }[];
  months: {
    month: string;
    totals: Record<string, number>;
    usedPct: Record<string, number | null>;
  }[];
}
interface Valuation {
  items: {
    variantId: string;
    sku: string;
    name: string;
    onHand: number;
    unitCostMinor: number | null;
    valueMinor: number | null;
  }[];
  totalMinor: number;
  missingCosts: number;
}

const SERVICES = [
  'Serwer (VPS)',
  'Cloudflare',
  'Poczta (Brevo)',
  'Better Stack',
  'PostHog',
  'Domena',
  'Stripe (opłaty stałe)',
  'Inne',
];

function tone(pct: number | null): 'active' | 'warn' | 'danger' {
  if (pct === null || pct < 50) return 'active';
  return pct < 80 ? 'warn' : 'danger';
}

/** Cost dashboard (ADR-0018): monthly spend per service vs the cap + internal stock valuation. */
export default async function CostDashboardPage() {
  await connection();
  const [d, v] = await Promise.all([
    adminGet<Dashboard>('/cost-dashboard'),
    adminGet<Valuation>('/stock-valuation'),
  ]);
  const month = new Date().toISOString().slice(0, 7);
  const current = d.months.find((m) => m.month === month);
  return (
    <>
      <PageHeader
        title="Koszty usług i wycena magazynu"
        description="Wpisuj miesięczne koszty usług z faktur. Limit budżetu ustawisz w Ustawieniach (finance.monthly_budget_cap); raport idzie do właściciela co poniedziałek."
      />
      <div className="grid gap-8">
        <section className="grid gap-4 sm:grid-cols-3">
          {Object.entries(d.cap).map(([cur, cap]) => {
            const used = current?.totals[cur] ?? 0;
            const pct = cap ? Math.round((used / cap) * 100) : null;
            return (
              <Stat
                key={cur}
                label={`Ten miesiąc (${cur})`}
                value={pln(used, cur)}
                hint={`limit ${pln(cap ?? 0, cur)} · ${pct ?? 0}%`}
              />
            );
          })}
          <Stat
            label="Wartość magazynu (koszt)"
            value={pln(v.totalMinor)}
            hint={
              v.missingCosts
                ? `${v.missingCosts} wariantów bez kosztu`
                : 'wewnętrzna wycena, nie dokument księgowy'
            }
          />
        </section>

        <Card title="Miesiące">
          {d.months.length === 0 ? (
            <EmptyState title="Brak wpisów kosztów" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Miesiąc</Th>
                  <Th>Suma</Th>
                  <Th>Wykorzystanie limitu</Th>
                </tr>
              </thead>
              <tbody>
                {d.months.map((m) => (
                  <tr key={m.month}>
                    <Td className="font-mono">{m.month}</Td>
                    <Td>
                      {Object.entries(m.totals)
                        .map(([c, a]) => pln(a, c))
                        .join(' · ')}
                    </Td>
                    <Td>
                      <span className="flex gap-1">
                        {Object.entries(m.usedPct).map(([c, p]) => (
                          <Pill key={c} tone={tone(p)}>
                            {c} {p === null ? 'bez limitu' : `${p}%`}
                          </Pill>
                        ))}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card title="Wpisy">
          <div className="grid gap-4">
            {d.entries.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Miesiąc</Th>
                    <Th>Usługa</Th>
                    <Th className="text-right">Kwota</Th>
                    <Th>Notatka</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {d.entries.map((e) => (
                    <tr key={`${e.month}-${e.service}`}>
                      <Td className="font-mono">{e.month}</Td>
                      <Td>{e.service}</Td>
                      <Td className="text-right">{pln(e.amountMinor, e.currency)}</Td>
                      <Td className="text-ink-muted">{e.note}</Td>
                      <Td>
                        <ActionForm
                          action={deleteCostEntry}
                          inline
                          submitLabel="Usuń"
                          submitVariant="danger"
                        >
                          <input type="hidden" name="month" value={e.month} />
                          <input type="hidden" name="service" value={e.service} />
                        </ActionForm>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}
            <ActionForm
              action={saveCostEntry}
              submitLabel="Zapisz koszt"
              resetOnSuccess
              className="grid items-end gap-3 md:grid-cols-[1fr_1.5fr_1fr_0.8fr_2fr_auto]"
            >
              <Field label="Miesiąc">
                <Input name="month" type="month" required defaultValue={month} />
              </Field>
              <Field label="Usługa">
                <Input name="service" required list="services" minLength={2} maxLength={60} />
              </Field>
              <datalist id="services">
                {SERVICES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <Field label="Kwota">
                <Input name="amount" required inputMode="decimal" placeholder="0,00" />
              </Field>
              <Field label="Waluta">
                <Select name="currency" defaultValue="EUR">
                  <option>EUR</option>
                  <option>PLN</option>
                  <option>USD</option>
                </Select>
              </Field>
              <Field label="Notatka">
                <Input name="note" maxLength={200} />
              </Field>
            </ActionForm>
          </div>
        </Card>

        <Card
          title="Wycena magazynu"
          description="Ilość × koszt jednostkowy z Kosztów i marż. Tylko do decyzji wewnętrznych."
        >
          {v.items.length === 0 ? (
            <EmptyState title="Brak towaru na stanie" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>SKU</Th>
                  <Th>Produkt</Th>
                  <Th className="text-right">Szt.</Th>
                  <Th className="text-right">Koszt jedn.</Th>
                  <Th className="text-right">Wartość</Th>
                </tr>
              </thead>
              <tbody>
                {v.items.map((i) => (
                  <tr key={i.variantId}>
                    <Td className="font-mono text-xs">{i.sku}</Td>
                    <Td>{i.name}</Td>
                    <Td className="text-right">{i.onHand}</Td>
                    <Td className="text-right">
                      {i.unitCostMinor === null ? (
                        <a href="/costs" className="text-danger text-xs">
                          uzupełnij
                        </a>
                      ) : (
                        pln(i.unitCostMinor)
                      )}
                    </Td>
                    <Td className="text-right">{pln(i.valueMinor)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
