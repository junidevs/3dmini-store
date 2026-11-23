import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Card, EmptyState, PageHeader, Pill } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt, pln } from '../../lib/format';
import { resolveTask } from '../launch-actions';

export const metadata = { title: 'Zadania' };

interface Task {
  id: string;
  kind: string;
  title: string;
  details: Record<string, unknown>;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

const KIND_PL: Record<string, string> = {
  reconciliation: 'Uzgodnienie płatności',
  dispute: 'Spór płatności',
  epr: 'EPR / opakowania',
  low_resin: 'Mało żywicy',
  credit_note: 'Korekta faktury',
};

function detailLine(d: Record<string, unknown>): string | null {
  const parts: string[] = [];
  if (typeof d.orderNumber === 'string') parts.push(d.orderNumber);
  if (typeof d.expectedMinor === 'number') parts.push(`oczekiwane ${pln(d.expectedMinor)}`);
  if (typeof d.actualMinor === 'number') parts.push(`w raporcie ${pln(d.actualMinor)}`);
  if (typeof d.amountMinor === 'number' && typeof d.currency === 'string')
    parts.push(pln(d.amountMinor, d.currency));
  if (typeof d.reason === 'string') parts.push(d.reason);
  if (typeof d.evidenceDueBy === 'number')
    parts.push(`dowody do ${dt(new Date(d.evidenceDueBy * 1000), false)}`);
  return parts.length ? parts.join(' · ') : null;
}

/** Work queue for humans: mismatches, disputes, EPR gaps, low resin, corrections. */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await connection();
  const status = (await searchParams).status === 'done' ? 'done' : 'open';
  const tasks = await adminGet<Task[]>(`/tasks?status=${status}`);
  return (
    <>
      <PageHeader
        title="Zadania"
        description="Sprawy wymagające decyzji człowieka. Powstają automatycznie: niezgodności w wypłatach, spory płatności (chargeback), brak rejestracji EPR, kończąca się żywica, korekty faktur."
        actions={
          <nav className="flex gap-1 text-sm" aria-label="Status">
            {(['open', 'done'] as const).map((s) => (
              <a
                key={s}
                href={`/tasks?status=${s}`}
                aria-current={s === status ? 'page' : undefined}
                className={`rounded-pill h-9 px-4 leading-9 ${s === status ? 'bg-tile font-medium' : 'text-ink-muted hover:bg-tile'}`}
              >
                {s === 'open' ? 'Otwarte' : 'Zamknięte'}
              </a>
            ))}
          </nav>
        }
      />
      {tasks.length === 0 ? (
        <EmptyState title={status === 'open' ? 'Brak otwartych zadań' : 'Brak zamkniętych zadań'}>
          {status === 'open' ? 'Wszystko jest uzgodnione.' : null}
        </EmptyState>
      ) : (
        <div className="grid gap-3">
          {tasks.map((t) => {
            const orderId = typeof t.details.orderId === 'string' ? t.details.orderId : null;
            const line = detailLine(t.details);
            return (
              <Card key={t.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="grid gap-1.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={t.kind === 'dispute' ? 'danger' : 'warn'}>
                        {KIND_PL[t.kind] ?? t.kind}
                      </Pill>
                      <span className="text-ink-muted text-xs">{dt(t.createdAt)}</span>
                    </div>
                    <p className="font-medium">{t.title}</p>
                    {line ? <p className="text-ink-muted">{line}</p> : null}
                    {orderId ? (
                      <a
                        href={`/orders/${orderId}`}
                        className="text-xs underline underline-offset-4"
                      >
                        Otwórz zamówienie →
                      </a>
                    ) : null}
                    {typeof t.details.buyUrl === 'string' && t.details.buyUrl ? (
                      <a
                        href={t.details.buyUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-xs underline underline-offset-4"
                      >
                        Zamów żywicę u dostawcy ↗
                      </a>
                    ) : t.kind === 'low_resin' ? (
                      <a
                        href="/production/catalog"
                        className="text-xs underline underline-offset-4"
                      >
                        Dodaj link do sklepu z żywicą →
                      </a>
                    ) : null}
                    {t.resolvedAt ? (
                      <p className="text-ink-muted text-xs">
                        Zamknięte {dt(t.resolvedAt)} przez {t.resolvedBy}
                      </p>
                    ) : null}
                  </div>
                  {t.status === 'open' ? (
                    <ActionForm action={resolveTask} inline submitLabel="Załatwione">
                      <input type="hidden" name="taskId" value={t.id} />
                    </ActionForm>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
