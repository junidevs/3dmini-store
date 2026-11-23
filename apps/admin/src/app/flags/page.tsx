import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Checkbox, PageHeader } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { setFlag } from '../settings/actions';

export const metadata = { title: 'Flagi' };

interface Flag {
  key: string;
  enabled: boolean;
  description: string;
}

export default async function FlagsPage() {
  await connection();
  const flags = await adminGet<Flag[]>('/flags');
  return (
    <>
      <PageHeader
        title="Flagi i wyłączniki"
        description="Awaryjne wyłączniki funkcji (checkout, płatności, przeglądarka 3D, tryb serwisowy). Działają od razu, bez wdrożenia."
      />
      <div className="border-line bg-surface divide-line divide-y rounded-md border">
        {flags.map((f) => (
          <div key={f.key} className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-medium">{f.description}</p>
              <p className="text-ink-muted font-mono text-xs">{f.key}</p>
            </div>
            <ActionForm action={setFlag.bind(null, f.key)} submitLabel="Zapisz" inline>
              <Checkbox
                name="enabled"
                label={f.enabled ? 'Włączona' : 'Wyłączona'}
                defaultChecked={f.enabled}
              />
            </ActionForm>
          </div>
        ))}
      </div>
    </>
  );
}
