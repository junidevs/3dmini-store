import { nextStatuses, type LineStatus } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { EmptyState, PageHeader, Pill } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { LINE_STATUS_PL, dt, requestTime } from '../../lib/format';
import { transitionLine } from '../ops-actions';
import { ProductionTabs } from './tabs';

export const metadata = { title: 'Produkcja' };

interface QueueRow {
  lineId: string;
  orderId: string;
  number: string;
  name: string;
  sku: string;
  scaleMm: number;
  finish: string;
  quantity: number;
  status: LineStatus;
  availability: string;
  editionNumber: number | null;
  createdAt: string;
  etaTo: string | null;
}

const COLUMNS: { title: string; statuses: LineStatus[] }[] = [
  { title: 'Do druku', statuses: ['paid', 'awaiting_cod', 'backordered'] },
  { title: 'W druku', statuses: ['in_production'] },
  { title: 'QC i malowanie', statuses: ['quality_check', 'painting'] },
  { title: 'Pakowanie', statuses: ['packing', 'ready_to_ship'] },
];

/** Kanban of order lines in fulfilment (oldest first); one click moves a line forward. */
export default async function ProductionPage() {
  await connection();
  const rows = await adminGet<QueueRow[]>('/production');
  const now = requestTime();
  const overdue = (r: QueueRow) =>
    r.etaTo !== null && new Date(r.etaTo).getTime() < now + 2 * 86_400_000;
  return (
    <>
      <PageHeader
        title="Produkcja"
        description={`${rows.length} pozycji w realizacji. Najstarsze zamówienia u góry; czerwony termin = mniej niż 2 dni do końca okna dostawy.`}
      />
      <ProductionTabs current="/production" />
      {rows.length === 0 ? (
        <EmptyState title="Kolejka jest pusta">
          Opłacone zamówienia pojawią się tutaj automatycznie.
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = rows.filter((r) => col.statuses.includes(r.status));
            return (
              <section
                key={col.title}
                className="bg-tile/50 grid content-start gap-3 rounded-md p-3"
              >
                <h2 className="flex items-center justify-between px-1 text-sm font-medium">
                  {col.title} <span className="text-ink-muted tabular text-xs">{items.length}</span>
                </h2>
                {items.map((r) => {
                  const next = nextStatuses(r.status).filter((s) => s !== 'cancelled');
                  return (
                    <article
                      key={r.lineId}
                      className="border-line bg-surface grid gap-2 rounded-sm border p-3 text-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="leading-snug font-medium">{r.name}</p>
                        <span className="tabular text-xs">×{r.quantity}</span>
                      </div>
                      <p className="text-ink-muted font-mono text-[11px]">
                        {r.sku} · {r.scaleMm} mm · {r.finish === 'painted' ? 'malowana' : 'surowa'}
                        {r.editionNumber ? ` · #${r.editionNumber}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <a
                          href={`/orders/${r.orderId}`}
                          className="font-mono underline-offset-4 hover:underline"
                        >
                          {r.number}
                        </a>
                        <Pill tone="demo">{LINE_STATUS_PL[r.status] ?? r.status}</Pill>
                        <span className={overdue(r) ? 'text-danger' : 'text-ink-muted'}>
                          do {dt(r.etaTo, false)}
                        </span>
                      </div>
                      {next.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {next.map((s) => (
                            <ActionForm
                              key={s}
                              action={transitionLine}
                              inline
                              submitLabel={`→ ${LINE_STATUS_PL[s] ?? s}`}
                              submitVariant="secondary"
                            >
                              <input type="hidden" name="lineId" value={r.lineId} />
                              <input type="hidden" name="to" value={s} />
                            </ActionForm>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
