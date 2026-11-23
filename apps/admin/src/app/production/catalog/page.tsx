import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import {
  Card,
  Checkbox,
  ExternalAnchor,
  Field,
  Input,
  PageHeader,
  Pill,
  Select,
} from '../../../components/ui';
import { adminGet } from '../../../lib/api';
import { pln } from '../../../lib/format';
import { savePrinter, saveResin } from '../../launch-actions';
import { ProductionTabs } from '../tabs';

export const metadata = { title: 'Drukarki i żywice' };

interface Printer {
  id: string;
  name: string;
  model: string;
  technology: string;
  resolutionUm: number;
  url: string;
  active: boolean;
}
interface Resin {
  id: string;
  brand: string;
  name: string;
  color: string;
  kind: string;
  pricePerLiterMinor: number;
  stockMl: number;
  lowStockMl: number;
  supplier: string;
  buyUrl: string;
  active: boolean;
}

const RESIN_KINDS: [string, string][] = [
  ['standard', 'Standardowa'],
  ['abs_like', 'ABS-like'],
  ['tough', 'Wytrzymała'],
  ['water_washable', 'Zmywalna wodą'],
  ['plant_based', 'Roślinna'],
  ['other', 'Inna'],
];

function PrinterForm({ p }: { p?: Printer }) {
  return (
    <ActionForm
      action={savePrinter}
      submitLabel={p ? 'Zapisz' : 'Dodaj drukarkę'}
      resetOnSuccess={!p}
      className="grid gap-3 sm:grid-cols-2"
    >
      <input type="hidden" name="id" value={p?.id ?? 'new'} />
      <Field label="Nazwa">
        <Input name="name" required maxLength={80} defaultValue={p?.name} />
      </Field>
      <Field label="Model">
        <Input name="model" required maxLength={80} defaultValue={p?.model} />
      </Field>
      <Field label="Technologia">
        <Select name="technology" defaultValue={p?.technology ?? 'msla'}>
          <option value="msla">MSLA</option>
          <option value="dlp">DLP</option>
          <option value="sla">SLA</option>
          <option value="fdm">FDM</option>
        </Select>
      </Field>
      <Field label="Rozdzielczość XY (µm)">
        <Input
          name="resolutionUm"
          type="number"
          min={5}
          max={500}
          defaultValue={p?.resolutionUm ?? 50}
        />
      </Field>
      <Field label="Link (instrukcja, części)" className="sm:col-span-2">
        <Input
          name="url"
          type="url"
          pattern="https://.*"
          placeholder="https://"
          maxLength={500}
          defaultValue={p?.url}
        />
      </Field>
      <Checkbox name="active" label="Aktywna" defaultChecked={p?.active ?? true} />
      <ExternalAnchor href={p?.url || undefined} label="Otwórz link" />
    </ActionForm>
  );
}

function ResinForm({ r }: { r?: Resin }) {
  return (
    <ActionForm
      action={saveResin}
      submitLabel={r ? 'Zapisz' : 'Dodaj żywicę'}
      resetOnSuccess={!r}
      className="grid gap-3 sm:grid-cols-3"
    >
      <input type="hidden" name="id" value={r?.id ?? 'new'} />
      <Field label="Marka">
        <Input name="brand" required maxLength={80} defaultValue={r?.brand} />
      </Field>
      <Field label="Nazwa">
        <Input name="name" required maxLength={80} defaultValue={r?.name} />
      </Field>
      <Field label="Kolor">
        <Input name="color" maxLength={40} defaultValue={r?.color} />
      </Field>
      <Field label="Rodzaj">
        <Select name="kind" defaultValue={r?.kind ?? 'standard'}>
          {RESIN_KINDS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Cena za litr (PLN)">
        <Input
          name="price"
          required
          inputMode="decimal"
          defaultValue={r ? (r.pricePerLiterMinor / 100).toFixed(2).replace('.', ',') : ''}
        />
      </Field>
      <Field label="Stan (ml)">
        <Input name="stockMl" type="number" min={0} defaultValue={r?.stockMl ?? 0} />
      </Field>
      <Field label="Alarm poniżej (ml)">
        <Input name="lowStockMl" type="number" min={0} defaultValue={r?.lowStockMl ?? 500} />
      </Field>
      <Field label="Dostawca">
        <Input name="supplier" maxLength={120} defaultValue={r?.supplier} />
      </Field>
      <Field label="Link do zamówienia" className="sm:col-span-2">
        <Input
          name="buyUrl"
          type="url"
          pattern="https://.*"
          placeholder="https://"
          maxLength={500}
          defaultValue={r?.buyUrl}
        />
      </Field>
      <Checkbox name="active" label="Aktywna" defaultChecked={r?.active ?? true} />
      <ExternalAnchor href={r?.buyUrl || undefined} label="Zamów żywicę" />
    </ActionForm>
  );
}

/** Admin-managed production catalogs: printers and resins (stock, price per litre). */
export default async function ProductionCatalogPage() {
  await connection();
  const [printers, resins] = await Promise.all([
    adminGet<Printer[]>('/printers'),
    adminGet<Resin[]>('/resins'),
  ]);
  return (
    <>
      <PageHeader
        title="Produkcja"
        description="Drukarki i żywice używane w kolejce druku. Stan żywicy zmniejsza się automatycznie po każdym wydruku."
      />
      <ProductionTabs current="/production/catalog" />
      <div className="grid gap-8">
        <section className="grid gap-3">
          <h2 className="text-base font-medium">Żywice</h2>
          {resins.map((r) => (
            <Card key={r.id}>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">
                  {r.brand} {r.name}
                </span>
                <span className="text-ink-muted">{pln(r.pricePerLiterMinor)} / l</span>
                {r.stockMl <= r.lowStockMl ? (
                  <Pill tone="danger">mało: {r.stockMl} ml</Pill>
                ) : (
                  <Pill tone="active">{r.stockMl} ml</Pill>
                )}
                {!r.active ? <Pill tone="draft">nieaktywna</Pill> : null}
                {r.supplier ? <span className="text-ink-muted">· {r.supplier}</span> : null}
              </div>
              <ResinForm r={r} />
            </Card>
          ))}
          <Card title="Nowa żywica">
            <ResinForm />
          </Card>
        </section>
        <section className="grid gap-3">
          <h2 className="text-base font-medium">Drukarki</h2>
          {printers.map((p) => (
            <Card key={p.id}>
              <PrinterForm p={p} />
            </Card>
          ))}
          <Card title="Nowa drukarka">
            <PrinterForm />
          </Card>
        </section>
      </div>
    </>
  );
}
