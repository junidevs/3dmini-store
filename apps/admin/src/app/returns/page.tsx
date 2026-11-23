import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Card, EmptyState, Field, Input, PageHeader, Pill, Select } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt } from '../../lib/format';
import { decideClaim, receiveWithdrawal } from '../ops-actions';

export const metadata = { title: 'Zwroty i reklamacje' };

interface WithdrawalRow {
  id: string;
  orderId: string;
  number: string;
  name: string;
  email: string;
  reason: string | null;
  lineIds: string[];
  status: string;
  statementAt: string;
}

interface ClaimRow {
  id: string;
  orderId: string;
  number: string;
  email: string;
  kind: string;
  description: string;
  photos: string[];
  riskScore: number;
  status: string;
  resolution: string | null;
  createdAt: string;
  line: string;
  sku: string;
}

const KIND_PL: Record<string, string> = {
  transit_damage: 'Uszkodzenie w transporcie',
  missing_part: 'Brak części',
  print_defect: 'Wada wydruku',
  other: 'Inne',
};

/** 14-day withdrawal deadline for the refund after the statement (Art. 13 CRD) is shown per case. */
function refundDeadline(statementAt: string): string {
  return dt(new Date(new Date(statementAt).getTime() + 14 * 86_400_000), false);
}

export default async function ReturnsPage() {
  await connection();
  const [withdrawals, claims] = await Promise.all([
    adminGet<WithdrawalRow[]>('/withdrawals'),
    adminGet<ClaimRow[]>('/claims'),
  ]);
  return (
    <>
      <PageHeader
        title="Zwroty i reklamacje"
        description="Odstąpienia od umowy (14 dni) i zgłoszenia uszkodzeń ze zdjęciami. Decyzję o reklamacji zawsze podejmuje człowiek."
      />
      <div className="grid gap-8">
        <section className="grid gap-3">
          <h2 className="text-base font-medium">Odstąpienia od umowy ({withdrawals.length})</h2>
          {withdrawals.length === 0 ? (
            <EmptyState title="Brak odstąpień" />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {withdrawals.map((w) => (
                <Card key={w.id}>
                  <div className="grid gap-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a href={`/orders/${w.orderId}`} className="font-mono font-medium">
                        {w.number}
                      </a>
                      <Pill tone={w.status === 'received' ? 'warn' : 'active'}>
                        {w.status === 'received' ? 'Czeka na zwrot towaru' : 'Towar przyjęty'}
                      </Pill>
                    </div>
                    <p>
                      {w.name} · {w.email}
                    </p>
                    <p className="text-ink-muted">
                      Oświadczenie: {dt(w.statementAt)} · pozycji: {w.lineIds.length} · zwrot
                      środków do {refundDeadline(w.statementAt)}
                    </p>
                    {w.reason ? <p className="text-ink-muted italic">„{w.reason}”</p> : null}
                    {w.status === 'received' ? (
                      <ActionForm
                        action={receiveWithdrawal}
                        inline
                        submitLabel="Towar dotarł - przyjmij na stan"
                      >
                        <input type="hidden" name="withdrawalId" value={w.id} />
                      </ActionForm>
                    ) : (
                      <a
                        href={`/orders/${w.orderId}`}
                        className="text-sm underline underline-offset-4"
                      >
                        Zleć zwrot środków w zamówieniu →
                      </a>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section className="grid gap-3">
          <h2 className="text-base font-medium">Reklamacje ({claims.length})</h2>
          {claims.length === 0 ? (
            <EmptyState title="Brak reklamacji" />
          ) : (
            <div className="grid gap-3">
              {claims.map((c) => (
                <Card key={c.id}>
                  <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
                    <div className="grid content-start gap-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={`/orders/${c.orderId}`} className="font-mono font-medium">
                          {c.number}
                        </a>
                        <Pill
                          tone={
                            c.status === 'submitted'
                              ? 'warn'
                              : c.status === 'approved'
                                ? 'active'
                                : 'danger'
                          }
                        >
                          {c.status}
                        </Pill>
                        <Pill
                          tone={c.riskScore >= 50 ? 'danger' : c.riskScore >= 25 ? 'warn' : 'demo'}
                        >
                          ryzyko {c.riskScore}
                        </Pill>
                        <span className="text-ink-muted text-xs">{dt(c.createdAt)}</span>
                      </div>
                      <p>
                        {KIND_PL[c.kind] ?? c.kind} · {c.line}{' '}
                        <span className="text-ink-muted font-mono text-xs">({c.sku})</span>
                      </p>
                      <p className="text-ink-muted">{c.email}</p>
                      <p className="whitespace-pre-line">{c.description}</p>
                      {c.photos.length ? (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {c.photos.map((key) => (
                            <li key={key}>
                              <a href={`/api/files/${key}`} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element -- private evidence via proxy */}
                                <img
                                  src={`/api/files/${key}`}
                                  alt="Zdjęcie z reklamacji"
                                  className="border-line h-28 w-28 rounded-sm border object-cover"
                                />
                              </a>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-danger text-xs">Brak zdjęć.</p>
                      )}
                      {c.resolution ? (
                        <p className="text-ink-muted">Decyzja: {c.resolution}</p>
                      ) : null}
                    </div>
                    {c.status === 'submitted' ? (
                      <ActionForm action={decideClaim} submitLabel="Zapisz decyzję">
                        <input type="hidden" name="claimId" value={c.id} />
                        <Field label="Decyzja">
                          <Select name="decision" defaultValue="approved">
                            <option value="approved">Uznaj</option>
                            <option value="rejected">Odrzuć</option>
                          </Select>
                        </Field>
                        <Field label="Rozwiązanie (trafi do klienta)">
                          <Input
                            name="resolution"
                            required
                            minLength={3}
                            maxLength={1000}
                            placeholder="np. wyślemy nową część w 3 dni robocze"
                          />
                        </Field>
                      </ActionForm>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
