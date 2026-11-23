import { PACKAGING_MATERIALS } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import {
  Card,
  DatePicker,
  Checkbox,
  ExternalAnchor,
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
import { dt, requestTime } from '../../lib/format';
import { deleteEpr, saveEpr, savePackaging } from '../launch-actions';

export const metadata = { title: 'Opakowania i EPR' };

interface Item {
  id: string;
  name: string;
  material: string;
  weightGrams: number;
  supplier: string;
  docRef: string;
  buyUrl: string;
  active: boolean;
}
interface Registration {
  countryCode: string;
  registry: string;
  registrationNumber: string;
  scheme: string;
  reportingPeriod: string;
  validUntil: string | null;
}

const MATERIAL_PL: Record<string, string> = {
  paper: 'Papier i tektura',
  plastic: 'Tworzywa sztuczne',
  glass: 'Szkło',
  metal: 'Metal',
  wood: 'Drewno',
  composite: 'Wielomateriałowe',
  other: 'Inne',
};

function ItemForm({ i }: { i?: Item }) {
  return (
    <ActionForm
      action={savePackaging}
      submitLabel={i ? 'Zapisz' : 'Dodaj'}
      resetOnSuccess={!i}
      className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1.5fr_1fr_1.5fr_1.5fr_2fr_auto_auto]"
    >
      <input type="hidden" name="id" value={i?.id ?? 'new'} />
      <Field label="Nazwa">
        <Input name="name" required maxLength={100} defaultValue={i?.name} />
      </Field>
      <Field label="Materiał">
        <Select name="material" defaultValue={i?.material ?? 'paper'}>
          {PACKAGING_MATERIALS.map((m) => (
            <option key={m} value={m}>
              {MATERIAL_PL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Waga (g)">
        <Input
          name="weightGrams"
          type="number"
          min={1}
          max={10000}
          required
          defaultValue={i?.weightGrams}
        />
      </Field>
      <Field label="Dostawca">
        <Input name="supplier" maxLength={120} defaultValue={i?.supplier} />
      </Field>
      <Field label="Deklaracja zgodności (nr)">
        <Input name="docRef" maxLength={120} defaultValue={i?.docRef} />
      </Field>
      <Field label="Link do zamówienia">
        <Input
          name="buyUrl"
          type="url"
          pattern="https://.*"
          placeholder="https://"
          maxLength={500}
          defaultValue={i?.buyUrl}
        />
      </Field>
      <Checkbox name="active" label="Aktywne" defaultChecked={i?.active ?? true} />
      <ExternalAnchor href={i?.buyUrl || undefined} label="Zamów" />
    </ActionForm>
  );
}

/**
 * PPWR packaging catalog (material, grams, supplier DoC) and EPR registrations per destination
 * country. Shipping to a country without a valid registration raises a task.
 */
export default async function PackagingPage() {
  await connection();
  const [items, epr] = await Promise.all([
    adminGet<Item[]>('/packaging'),
    adminGet<{ registrations: Registration[]; missing: string[] }>('/epr'),
  ]);
  const now = requestTime();
  return (
    <>
      <PageHeader
        title="Opakowania i EPR"
        description="Katalog opakowań używany przy pakowaniu (waga materiałów trafia do raportów BDO/LUCID) oraz rejestracje producenta w krajach wysyłki."
      />
      <div className="grid gap-8">
        {epr.missing.length ? (
          <div className="border-danger/40 bg-danger/5 text-danger rounded-md border p-4 text-sm">
            Wysyłki bez ważnej rejestracji EPR: <strong>{epr.missing.join(', ')}</strong>. Dodaj
            rejestrację poniżej albo wstrzymaj sprzedaż do tych krajów w Rynkach.
          </div>
        ) : null}
        <Card title="Katalog opakowań">
          <div className="grid gap-4">
            {items.map((i) => (
              <ItemForm key={i.id} i={i} />
            ))}
            <div className="border-line border-t pt-4">
              <ItemForm />
            </div>
          </div>
        </Card>
        <Card
          title="Rejestracje EPR"
          description="Polska: BDO. Niemcy: LUCID + system. Pozostałe kraje przed startem sprzedaży."
        >
          {epr.registrations.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Kraj</Th>
                  <Th>Rejestr</Th>
                  <Th>Numer</Th>
                  <Th>System / organizacja</Th>
                  <Th>Raport</Th>
                  <Th>Ważna do</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {epr.registrations.map((r) => (
                  <tr key={r.countryCode}>
                    <Td className="font-mono">{r.countryCode}</Td>
                    <Td>{r.registry}</Td>
                    <Td className="font-mono">{r.registrationNumber}</Td>
                    <Td>{r.scheme || '—'}</Td>
                    <Td>{r.reportingPeriod}</Td>
                    <Td>
                      {r.validUntil ? (
                        new Date(r.validUntil).getTime() < now ? (
                          <Pill tone="danger">{dt(r.validUntil, false)}</Pill>
                        ) : (
                          dt(r.validUntil, false)
                        )
                      ) : (
                        'bezterminowo'
                      )}
                    </Td>
                    <Td>
                      <ActionForm
                        action={deleteEpr}
                        inline
                        submitLabel="Usuń"
                        submitVariant="danger"
                        confirmMessage={`Usunąć rejestrację ${r.countryCode}?`}
                      >
                        <input type="hidden" name="countryCode" value={r.countryCode} />
                      </ActionForm>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="text-ink-muted mb-4 text-sm">
              Brak rejestracji. Numer BDO to dane firmy - wpisz go, gdy go otrzymasz ([XXXXX]).
            </p>
          )}
          <div className="mt-5">
            <ActionForm
              action={saveEpr}
              submitLabel="Zapisz rejestrację"
              resetOnSuccess
              className="grid items-end gap-3 md:grid-cols-6"
            >
              <Field label="Kraj">
                <Input name="countryCode" required maxLength={2} placeholder="PL" />
              </Field>
              <Field label="Rejestr">
                <Input name="registry" required placeholder="BDO" />
              </Field>
              <Field label="Numer">
                <Input name="registrationNumber" required />
              </Field>
              <Field label="System">
                <Input name="scheme" />
              </Field>
              <Field label="Raport">
                <Select name="reportingPeriod" defaultValue="yearly">
                  <option value="monthly">miesięczny</option>
                  <option value="quarterly">kwartalny</option>
                  <option value="yearly">roczny</option>
                </Select>
              </Field>
              <Field label="Ważna do">
                <DatePicker name="validUntil" />
              </Field>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
