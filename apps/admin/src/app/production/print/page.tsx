import { PRINT_JOB_FLOW, type PrintJobStatus } from '@3dmini/contracts';
import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { Card, EmptyState, Field, Input, PageHeader, Pill, Select } from '../../../components/ui';
import { adminGet } from '../../../lib/api';
import { LINE_STATUS_PL, dt } from '../../../lib/format';
import { createPrintJob, movePrintJob } from '../../launch-actions';
import { ProductionTabs } from '../tabs';

export const metadata = { title: 'Kolejka druku' };

interface Line {
  id: string;
  name: string;
  sku: string;
  quantity: number;
  status: string;
  number: string;
  resinMl?: number | null;
}

interface Job {
  id: string;
  number: number;
  status: PrintJobStatus;
  lines: Line[];
  resinMl: number;
  failureReason: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  printer: string | null;
  resin: string | null;
}

interface Printer {
  id: string;
  name: string;
  active: boolean;
}
interface Resin {
  id: string;
  brand: string;
  name: string;
  stockMl: number;
  active: boolean;
}

const JOB_PL: Record<PrintJobStatus, string> = {
  queued: 'W kolejce',
  printing: 'Drukuje się',
  washed: 'Umyte',
  cured: 'Utwardzone',
  qa_passed: 'Kontrola OK',
  failed: 'Nieudany wydruk',
};

const MOVE_PL: Record<PrintJobStatus, string> = {
  queued: 'Wróć do kolejki',
  printing: 'Start druku',
  washed: 'Umyte',
  cured: 'Utwardzone',
  qa_passed: 'Kontrola OK',
  failed: 'Nieudany',
};

/**
 * Print queue (MASTER_PROMPT <production_and_craft>): plates grouped from order lines, assigned
 * to a printer and resin. Start moves paid lines to "in production"; resin stock drops when the
 * plate leaves the printer, a low level raises a task.
 */
export default async function PrintQueuePage() {
  await connection();
  const [queue, printerRows, resinRows] = await Promise.all([
    adminGet<{ jobs: Job[]; waiting: Line[] }>('/print-jobs'),
    adminGet<Printer[]>('/printers'),
    adminGet<Resin[]>('/resins'),
  ]);
  const printers = printerRows.filter((p) => p.active);
  const resins = resinRows.filter((r) => r.active);
  const open = queue.jobs.filter((j) => j.status !== 'qa_passed');
  const done = queue.jobs.filter((j) => j.status === 'qa_passed');
  return (
    <>
      <PageHeader
        title="Produkcja"
        description="Zlecenia druku: zaznacz pozycje na jedną płytę, wybierz drukarkę i żywicę, potem prowadź zlecenie przez kolejne etapy."
      />
      <ProductionTabs current="/production/print" />
      <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
        <section className="grid content-start gap-3">
          <h2 className="text-base font-medium">Zlecenia w toku ({open.length})</h2>
          {open.length === 0 ? (
            <EmptyState title="Brak zleceń w toku" />
          ) : (
            open.map((j) => {
              const next = PRINT_JOB_FLOW[j.status] as readonly PrintJobStatus[];
              return (
                <Card key={j.id}>
                  <div className="grid gap-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-medium">#{j.number}</span>
                      <Pill
                        tone={
                          j.status === 'failed'
                            ? 'danger'
                            : j.status === 'printing'
                              ? 'warn'
                              : 'active'
                        }
                      >
                        {JOB_PL[j.status]}
                      </Pill>
                      <span className="text-ink-muted text-xs">
                        {j.printer ?? 'bez drukarki'} · {j.resin ?? 'bez żywicy'} · {j.resinMl} ml ·
                        utworzone {dt(j.createdAt)}
                      </span>
                    </div>
                    {j.failureReason ? (
                      <p className="text-danger text-xs">Przyczyna: {j.failureReason}</p>
                    ) : null}
                    <ul className="text-ink-muted grid gap-0.5 text-xs">
                      {j.lines.map((l) => (
                        <li key={l.id}>
                          <a href={`/orders?q=${l.number}`} className="font-mono">
                            {l.number}
                          </a>{' '}
                          · {l.quantity} × {l.name} ({l.sku}) ·{' '}
                          {LINE_STATUS_PL[l.status] ?? l.status}
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {next
                        .filter((s) => s !== 'failed')
                        .map((to) => (
                          <ActionForm
                            key={to}
                            action={movePrintJob}
                            inline
                            submitLabel={MOVE_PL[to]}
                          >
                            <input type="hidden" name="jobId" value={j.id} />
                            <input type="hidden" name="to" value={to} />
                          </ActionForm>
                        ))}
                      {next.includes('failed') ? (
                        <ActionForm
                          action={movePrintJob}
                          inline
                          submitLabel="Oznacz nieudany"
                          submitVariant="danger"
                        >
                          <input type="hidden" name="jobId" value={j.id} />
                          <input type="hidden" name="to" value="failed" />
                          <Input
                            name="failureReason"
                            required
                            placeholder="Przyczyna, np. odklejone podpory"
                            className="h-8 w-56 text-xs"
                          />
                        </ActionForm>
                      ) : null}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
          {done.length ? (
            <p className="text-ink-muted text-xs">
              Zakończone w ostatnich 7 dniach: {done.map((j) => `#${j.number}`).join(', ')}
            </p>
          ) : null}
        </section>

        <Card
          title="Nowe zlecenie"
          description="Pozycje opłacone, drukowane na zamówienie lub zaległe."
        >
          {queue.waiting.length === 0 ? (
            <p className="text-ink-muted text-sm">Nic nie czeka na druk.</p>
          ) : (
            <ActionForm action={createPrintJob} submitLabel="Utwórz zlecenie">
              <fieldset className="grid max-h-72 gap-1 overflow-y-auto text-sm">
                <legend className="text-ink-muted mb-1 text-xs font-medium">Pozycje</legend>
                {queue.waiting.map((l) => (
                  <label key={l.id} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      name="lineIds"
                      value={l.id}
                      className="mt-1 accent-[var(--color-accent)]"
                    />
                    <span>
                      <span className="font-mono text-xs">{l.number}</span> {l.quantity} × {l.name}{' '}
                      <span className="text-ink-muted text-xs">
                        ({l.sku}
                        {l.resinMl ? `, ~${l.resinMl * l.quantity} ml` : ''})
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <Field label="Drukarka">
                <Select name="printerId" defaultValue="">
                  <option value="">—</option>
                  {printers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Żywica">
                <Select name="resinId" defaultValue="">
                  <option value="">—</option>
                  {resins.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.brand} {r.name} ({r.stockMl} ml)
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Zużycie żywicy na płytę (ml)"
                hint="Z kalkulacji kosztów wariantu lub ze slicera."
              >
                <Input name="resinMl" type="number" min={0} max={10000} defaultValue={0} />
              </Field>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
