import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { ReplyBox } from '../../../components/reply-box';
import { Card, Field, PageHeader, Pill, Select } from '../../../components/ui';
import { AdminApiError, adminGet } from '../../../lib/api';
import { ORDER_STATUS_PL, dt } from '../../../lib/format';
import { replyTicket } from '../../ops-actions';
import { TICKET_STATUS_PL, TOPIC_PL, type TicketRow } from '../../../lib/tickets';

export const metadata = { title: 'Zgłoszenie' };

interface TicketDetail extends TicketRow {
  messages: {
    id: number;
    author: string;
    authorName: string | null;
    body: string;
    createdAt: string;
  }[];
  order: { id: string; number: string; status: string } | null;
  customerOrders: { id: string; number: string; status: string; createdAt: string }[];
}

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const replies = await adminGet<{ id: string; title: string; body: string }[]>(
    '/canned-replies',
  ).catch(() => []);
  let t: TicketDetail;
  try {
    t = await adminGet<TicketDetail>(`/tickets/${id}`);
  } catch (e) {
    if (e instanceof AdminApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <>
      <PageHeader
        back={{ href: '/tickets', label: 'Zgłoszenia' }}
        title={`#${t.number} · ${t.subject}`}
        description={`${t.name ? `${t.name} · ` : ''}${t.email} · ${TOPIC_PL[t.topic] ?? t.topic} · SLA ${dt(t.slaDueAt)}`}
        actions={
          <Pill tone={t.status === 'open' ? 'warn' : 'demo'}>
            {TICKET_STATUS_PL[t.status] ?? t.status}
          </Pill>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4">
          <ol className="grid gap-3">
            {t.messages.map((m) => (
              <li
                key={m.id}
                className={`max-w-3xl rounded-md border p-4 text-sm ${m.author === 'staff' ? 'border-line bg-tile/60 justify-self-end' : 'border-line bg-surface'}`}
              >
                <p className="text-ink-muted mb-2 text-xs">
                  {m.author === 'staff' ? `Obsługa · ${m.authorName ?? ''}` : 'Klient'} ·{' '}
                  {dt(m.createdAt)}
                </p>
                <p className="leading-relaxed whitespace-pre-line">{m.body}</p>
              </li>
            ))}
          </ol>
          <Card
            title="Odpowiedz"
            description="Klient otrzyma odpowiedź e-mailem (Mailpit lokalnie: http://localhost:58025)."
          >
            <ActionForm action={replyTicket} submitLabel="Wyślij odpowiedź" resetOnSuccess>
              <input type="hidden" name="ticketId" value={t.id} />
              <div className="grid gap-1.5 text-sm">
                <span className="text-ink-muted text-xs font-medium">Treść</span>
                <ReplyBox replies={replies} />
              </div>
              <Field label="Status po wysłaniu">
                <Select name="status" defaultValue="pending" className="w-56">
                  <option value="pending">Czeka na klienta</option>
                  <option value="open">Otwarte</option>
                  <option value="closed">Zamknięte</option>
                </Select>
              </Field>
            </ActionForm>
          </Card>
        </div>
        <aside className="grid content-start gap-4">
          {t.order ? (
            <Card title="Powiązane zamówienie">
              <a href={`/orders/${t.order.id}`} className="font-mono text-sm font-medium">
                {t.order.number}
              </a>
              <p className="text-ink-muted text-xs">
                {ORDER_STATUS_PL[t.order.status] ?? t.order.status}
              </p>
            </Card>
          ) : null}
          <Card title="Historia klienta">
            {t.customerOrders.length ? (
              <ul className="grid gap-2 text-sm">
                {t.customerOrders.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2">
                    <a href={`/orders/${o.id}`} className="font-mono">
                      {o.number}
                    </a>
                    <span className="text-ink-muted text-xs">{dt(o.createdAt, false)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted text-sm">Brak zamówień na ten adres.</p>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
