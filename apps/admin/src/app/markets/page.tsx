import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Checkbox, Input, PageHeader, Pill } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { updateMarket } from '../settings/actions';

export const metadata = { title: 'Rynki' };

interface MarketRow {
  countryCode: string;
  currency: string;
  enabled: boolean;
  eprRegistrationId: string | null;
}

const NAMES = new Intl.DisplayNames(['pl'], { type: 'region' });

export default async function MarketsPage() {
  await connection();
  const markets = await adminGet<MarketRow[]>('/markets');
  const sorted = [...markets].sort(
    (a, b) => Number(b.enabled) - Number(a.enabled) || a.countryCode.localeCompare(b.countryCode),
  );
  return (
    <>
      <PageHeader
        title="Rynki"
        description="Kraj dostawy wyznacza walutę (PL → PLN, UE → EUR, USA → USD). Kraj można włączyć dopiero po wpisaniu rejestracji opakowaniowej EPR (np. LUCID w Niemczech)."
      />
      <div className="border-line bg-surface divide-line divide-y rounded-md border">
        {sorted.map((m) => (
          <div
            key={m.countryCode}
            className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          >
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs">{m.countryCode}</span>
              <span className="text-sm font-medium">
                {NAMES.of(m.countryCode) ?? m.countryCode}
              </span>
              <Pill tone={m.enabled ? 'active' : 'draft'}>
                {m.enabled ? `aktywny · ${m.currency}` : m.currency}
              </Pill>
            </div>
            <ActionForm action={updateMarket.bind(null, m.countryCode)} submitLabel="Zapisz" inline>
              <Input
                name="eprRegistrationId"
                defaultValue={m.eprRegistrationId ?? ''}
                placeholder="Nr rejestracji EPR"
                className="w-56"
              />
              <Checkbox name="enabled" label="Sprzedaż włączona" defaultChecked={m.enabled} />
            </ActionForm>
          </div>
        ))}
      </div>
    </>
  );
}
