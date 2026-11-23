import { connection } from 'next/server';
import { EmptyState, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt, requestTime } from '../../lib/format';
import { TICKET_STATUS_PL, TOPIC_PL, type TicketRow } from '../../lib/tickets';

export const metadata = { title: 'Zgłoszenia' };

const TABS = [
  ['', 'Wszystkie'],
  ['open', 'Otwarte'],
  ['pending', 'Czeka na klienta'],
  ['closed', 'Zamknięte'],
] as const;

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const status = ['open', 'pending', 'closed'].includes(sp.status ?? '') ? sp.status : undefined;
  const rows = await adminGet<TicketRow[]>(`/tickets${status ? `?status=${status}` : ''}`);
  const now = requestTime();
  return (
    <>
      <PageHeader
        title="Zgłoszenia"
        description="Wiadomości z formularza kontaktowego. Kolejność wg terminu SLA (1 dzień roboczy)."
      />
      <nav aria-label="Status" className="mb-4 flex gap-1 text-sm">
        {TABS.map(([value, label]) => (
          <a
            key={value}
            href={value ? `/tickets?status=${value}` : '/tickets'}
            aria-current={(status ?? '') === value ? 'page' : undefined}
            className={`rounded-pill px-3 py-1.5 ${(status ?? '') === value ? 'bg-tile text-ink font-medium' : 'text-ink-muted hover:text-ink'}`}
          >
            {label}
          </a>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="Brak zgłoszeń" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Temat</Th>
              <Th>Klient</Th>
              <Th>Kategoria</Th>
              <Th>Status</Th>
              <Th>SLA</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const late = t.status === 'open' && new Date(t.slaDueAt).getTime() < now;
              return (
                <tr key={t.id} className="hover:bg-tile/50">
                  <Td className="font-mono">{t.number}</Td>
                  <Td>
                    <a
                      href={`/tickets/${t.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {t.subject}
                    </a>
                  </Td>
                  <Td className="text-ink-muted">
                    {t.name ? `${t.name} · ` : ''}
                    {t.email}
                  </Td>
                  <Td>{TOPIC_PL[t.topic] ?? t.topic}</Td>
                  <Td>
                    <Pill
                      tone={t.status === 'open' ? 'warn' : t.status === 'closed' ? 'draft' : 'demo'}
                    >
                      {TICKET_STATUS_PL[t.status] ?? t.status}
                    </Pill>
                  </Td>
                  <Td className={late ? 'text-danger' : 'text-ink-muted'}>{dt(t.slaDueAt)}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
