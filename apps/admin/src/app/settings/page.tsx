import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Input, PageHeader, Pill, Select, Textarea } from '../../components/ui';
import { type AdminSetting, adminGet } from '../../lib/api';
import { updateSetting } from './actions';

export const metadata = { title: 'Ustawienia platformy' };

const GROUPS: { prefix: string; title: string }[] = [
  { prefix: 'brand.', title: 'Marka' },
  { prefix: 'tax.', title: 'Podatki' },
  { prefix: 'checkout.', title: 'Płatności' },
  { prefix: 'inventory.', title: 'Magazyn i rezerwacje' },
  { prefix: 'drops.', title: 'Limitowane dropy' },
  { prefix: 'cod.', title: 'Płatność przy odbiorze' },
  { prefix: 'shipping.', title: 'Wysyłka' },
  { prefix: 'fulfillment.', title: 'Realizacja i terminy' },
  { prefix: 'withdrawal.', title: 'Odstąpienia' },
  { prefix: 'email.', title: 'E-mail' },
  { prefix: 'maintenance.', title: 'Tryb serwisowy' },
];

const ENUMS: Record<string, [string, string][]> = {
  'tax.regime': [
    ['vat_active', 'Czynny podatnik VAT (ceny z VAT)'],
    ['exempt', 'Zwolnienie z VAT (art. 113)'],
  ],
};

function ValueInput({ setting }: { setting: AdminSetting }) {
  const options = ENUMS[setting.key];
  if (options) {
    return (
      <>
        <input type="hidden" name="kind" value="string" />
        <Select name="value" defaultValue={String(setting.value)} className="w-72">
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </>
    );
  }
  if (typeof setting.value === 'number') {
    return (
      <>
        <input type="hidden" name="kind" value="number" />
        <Input name="value" type="number" defaultValue={setting.value} className="w-36" />
      </>
    );
  }
  if (typeof setting.value === 'string') {
    return (
      <>
        <input type="hidden" name="kind" value="string" />
        <Input name="value" defaultValue={setting.value} className="w-72" />
      </>
    );
  }
  return (
    <>
      <input type="hidden" name="kind" value="json" />
      <Textarea
        name="value"
        defaultValue={JSON.stringify(setting.value, null, 2)}
        rows={3}
        className="w-96 font-mono text-xs"
      />
    </>
  );
}

export default async function SettingsPage() {
  await connection();
  const settings = await adminGet<AdminSetting[]>('/settings');
  return (
    <>
      <PageHeader
        title="Ustawienia platformy"
        description="Wartości biznesowe edytowane bez programisty. Każda zmiana jest walidowana, wersjonowana i zapisana w dzienniku audytu. Kwoty w groszach/centach (np. 25000 = 250,00 zł)."
      />
      <div className="grid gap-8">
        {GROUPS.map((group) => {
          const items = settings.filter((s) => s.key.startsWith(group.prefix));
          if (items.length === 0) return null;
          return (
            <section key={group.prefix} className="grid gap-2">
              <h2 className="text-ink-muted text-xs font-medium tracking-wide uppercase">
                {group.title}
              </h2>
              <div className="border-line bg-surface divide-line divide-y rounded-md border">
                {items.map((s) => (
                  <div key={s.key} className="grid gap-3 p-5 lg:grid-cols-[1fr_auto]">
                    <div className="grid gap-1">
                      <p className="text-sm font-medium">{s.description}</p>
                      <p className="text-ink-muted flex flex-wrap items-center gap-2 font-mono text-xs">
                        {s.key}
                        {s.unit ? <span>· {s.unit}</span> : null}
                        {s.public ? <Pill tone="draft">widoczne w sklepie</Pill> : null}
                        <Pill tone="draft">rola: {s.ownerRole}</Pill>
                      </p>
                    </div>
                    <ActionForm
                      action={updateSetting.bind(null, s.key)}
                      submitLabel="Zapisz"
                      inline
                    >
                      <ValueInput setting={s} />
                    </ActionForm>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
