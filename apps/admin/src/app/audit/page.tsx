import { connection } from 'next/server';
import { Input, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { type AuditItem, adminGet } from '../../lib/api';

export const metadata = { title: 'Dziennik audytu' };

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; page?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const page = Math.max(0, Number.parseInt(sp.page ?? '0', 10) || 0);
  const q = new URLSearchParams({ limit: '100', offset: String(page * 100) });
  if (sp.entity && /^[a-z_]{1,40}$/.test(sp.entity)) q.set('entity', sp.entity);
  const data = await adminGet<{ items: AuditItem[]; chainIntact: boolean }>(
    `/audit?${q.toString()}`,
  );
  return (
    <>
      <PageHeader
        title="Dziennik audytu"
        description="Każda zmiana w panelu, tylko do dopisywania. Wpisy są połączone łańcuchem skrótów SHA-256 - modyfikacja historii jest wykrywana."
        actions={
          data.chainIntact ? (
            <Pill tone="active">łańcuch nienaruszony</Pill>
          ) : (
            <Pill tone="danger">łańcuch przerwany!</Pill>
          )
        }
      />
      <form className="mb-4 flex gap-2">
        <Input
          name="entity"
          defaultValue={sp.entity}
          placeholder="Filtr: product, variant, setting, page…"
          className="max-w-xs"
        />
        <button
          className="border-line bg-surface rounded-pill h-10 border px-4 text-sm"
          type="submit"
        >
          Filtruj
        </button>
      </form>
      <Table>
        <thead>
          <tr>
            <Th>Kiedy</Th>
            <Th>Kto</Th>
            <Th>Akcja</Th>
            <Th>Obiekt</Th>
            <Th>Szczegóły</Th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((i) => (
            <tr key={i.id}>
              <Td className="text-ink-muted whitespace-nowrap">
                {new Date(i.at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}
              </Td>
              <Td>{i.actorId ?? i.actorType}</Td>
              <Td className="font-mono text-xs">{i.action}</Td>
              <Td className="text-ink-muted font-mono text-xs">
                {i.entity}
                {i.entityId ? ` · ${i.entityId.slice(0, 8)}` : ''}
              </Td>
              <Td>
                {i.diff ? (
                  <details>
                    <summary className="text-ink-muted cursor-pointer text-xs">pokaż</summary>
                    <pre className="bg-tile mt-2 max-w-md overflow-auto rounded-sm p-2 text-[11px]">
                      {JSON.stringify(i.diff, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <div className="mt-4 flex gap-3 text-sm">
        {page > 0 ? (
          <a href={`/audit?page=${page - 1}${sp.entity ? `&entity=${sp.entity}` : ''}`}>← Nowsze</a>
        ) : null}
        {data.items.length === 100 ? (
          <a href={`/audit?page=${page + 1}${sp.entity ? `&entity=${sp.entity}` : ''}`}>
            Starsze →
          </a>
        ) : null}
      </div>
    </>
  );
}
