import { connection } from 'next/server';
import { type AdminSetting, adminGet } from '../../lib/api';

export const metadata = { title: 'Ustawienia platformy' };

interface Flag {
  key: string;
  enabled: boolean;
  description: string;
}

interface MarketRow {
  countryCode: string;
  currency: string;
  enabled: boolean;
}

export default async function SettingsPage() {
  await connection();
  const [settings, flags, markets] = await Promise.all([
    adminGet<AdminSetting[]>('/settings'),
    adminGet<Flag[]>('/flags'),
    adminGet<MarketRow[]>('/markets'),
  ]);
  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-semibold">Ustawienia platformy</h1>
        <p className="text-ink-muted">
          Rejestr ustawień (ADR-0015). Edycja z audytem i historią wersji - etap S10.
        </p>
      </header>
      <section className="border-line bg-surface overflow-x-auto rounded-md border">
        <table className="w-full text-left">
          <thead className="bg-tile text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Klucz
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Wartość
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Opis
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Właściciel
              </th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {settings.map((s) => (
              <tr key={s.key}>
                <td className="px-4 py-3 font-mono text-xs">{s.key}</td>
                <td className="px-4 py-3 font-mono text-xs">
                  {JSON.stringify(s.value)}{' '}
                  {s.unit ? <span className="text-ink-muted">{s.unit}</span> : null}
                </td>
                <td className="px-4 py-3">{s.description}</td>
                <td className="px-4 py-3">
                  {s.ownerRole}
                  {s.public ? ' · publiczne' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="border-line bg-surface rounded-md border p-5">
          <h2 className="mb-3 text-lg font-semibold">Flagi i wyłączniki</h2>
          <ul className="grid gap-2">
            {flags.map((f) => (
              <li key={f.key} className="flex justify-between gap-4">
                <span>
                  <span className="font-mono text-xs">{f.key}</span>
                  <span className="text-ink-muted block text-xs">{f.description}</span>
                </span>
                <span className={f.enabled ? 'text-success' : 'text-ink-muted'}>
                  {f.enabled ? 'włączona' : 'wyłączona'}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="border-line bg-surface rounded-md border p-5">
          <h2 className="mb-3 text-lg font-semibold">Rynki</h2>
          <p className="text-ink-muted mb-3 text-xs">
            Kraj można włączyć dopiero po wpisaniu rejestracji EPR (ADR-0001/0002).
          </p>
          <ul className="tabular grid grid-cols-3 gap-2 text-xs">
            {markets.map((m) => (
              <li
                key={m.countryCode}
                className={m.enabled ? 'text-success font-semibold' : 'text-ink-muted'}
              >
                {m.countryCode} · {m.currency}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
