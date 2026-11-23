import { formatMoneyInput, isoToWarsawLocal } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import {
  Card,
  DatePicker,
  Checkbox,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Pill,
  Select,
  Table,
  Td,
  Th,
} from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt, pln } from '../../lib/format';
import { saveCoupon } from '../ops-actions';

export const metadata = { title: 'Kupony' };

interface Coupon {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  currency: string | null;
  minSubtotalMinor: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  active: boolean;
  description: string;
}

function CouponForm({ c }: { c?: Coupon }) {
  return (
    <ActionForm action={saveCoupon} submitLabel={c ? 'Zapisz' : 'Dodaj kupon'} resetOnSuccess={!c}>
      <div className="grid gap-4 md:grid-cols-4">
        <Field label="Kod">
          <Input
            name="code"
            defaultValue={c?.code}
            readOnly={Boolean(c)}
            required
            pattern="[A-Za-z0-9-]{3,32}"
            placeholder="WIOSNA10"
            className="font-mono uppercase"
          />
        </Field>
        <Field label="Rodzaj">
          <Select name="kind" defaultValue={c?.kind ?? 'percent'}>
            <option value="percent">Procent</option>
            <option value="fixed">Kwota (PLN)</option>
          </Select>
        </Field>
        <Field label="Wartość" hint="Procent (1-90) lub kwota, np. 20,00">
          <Input
            name="value"
            required
            defaultValue={
              c ? (c.kind === 'fixed' ? formatMoneyInput(c.value) : String(c.value)) : ''
            }
            inputMode="decimal"
          />
        </Field>
        <Field label="Min. wartość koszyka (PLN)">
          <Input
            name="minSubtotal"
            defaultValue={formatMoneyInput(c?.minSubtotalMinor)}
            inputMode="decimal"
            placeholder="opcjonalnie"
          />
        </Field>
        <Field label="Od (czas warszawski)">
          <DatePicker
            name="startsAt"
            mode="datetime"
            defaultValue={isoToWarsawLocal(c?.startsAt)}
          />
        </Field>
        <Field label="Do">
          <DatePicker name="endsAt" mode="datetime" defaultValue={isoToWarsawLocal(c?.endsAt)} />
        </Field>
        <Field label="Limit użyć">
          <Input
            name="usageLimit"
            type="number"
            min={0}
            defaultValue={c?.usageLimit ?? ''}
            placeholder="bez limitu"
          />
        </Field>
        <Field label="Opis wewnętrzny">
          <Input name="description" defaultValue={c?.description} maxLength={200} />
        </Field>
      </div>
      <Checkbox name="active" label="Aktywny" defaultChecked={c?.active ?? true} />
    </ActionForm>
  );
}

/** Coupons: owner creates and edits (the api enforces the owner role and audits every change). */
export default async function CouponsPage() {
  await connection();
  const rows = await adminGet<Coupon[]>('/coupons');
  return (
    <>
      <PageHeader
        title="Kupony"
        description="Kody rabatowe. Sprawdzanie kodu w sklepie ma limit prób (ochrona przed zgadywaniem). Rabat liczy wyłącznie serwer."
      />
      <div className="grid gap-6">
        <Card title="Nowy kupon">
          <CouponForm />
        </Card>
        {rows.length === 0 ? (
          <EmptyState title="Brak kuponów" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Kod</Th>
                <Th>Rabat</Th>
                <Th>Okres</Th>
                <Th className="text-right">Użycia</Th>
                <Th>Status</Th>
                <Th>Edycja</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.code}>
                  <Td className="font-mono font-medium">{c.code}</Td>
                  <Td>
                    {c.kind === 'percent' ? `${c.value}%` : pln(c.value, c.currency ?? 'PLN')}
                    {c.minSubtotalMinor ? (
                      <span className="text-ink-muted text-xs">
                        {' '}
                        · od {pln(c.minSubtotalMinor)}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-ink-muted text-xs">
                    {c.startsAt ? dt(c.startsAt) : '—'} → {c.endsAt ? dt(c.endsAt) : '∞'}
                  </Td>
                  <Td className="text-right">
                    {c.usedCount}
                    {c.usageLimit ? ` / ${c.usageLimit}` : ''}
                  </Td>
                  <Td>
                    {c.active ? (
                      <Pill tone="active">aktywny</Pill>
                    ) : (
                      <Pill tone="draft">wyłączony</Pill>
                    )}
                  </Td>
                  <Td>
                    <details>
                      <summary className="cursor-pointer text-sm">Edytuj</summary>
                      <div className="bg-bg border-line mt-3 min-w-[720px] rounded-md border p-4">
                        <CouponForm c={c} />
                      </div>
                    </details>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
