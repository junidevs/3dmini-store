import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Card, EmptyState, Field, PageHeader, Pill, Textarea } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { dt } from '../../lib/format';
import { moderateReview } from './actions';

export const metadata = { title: 'Opinie' };

interface ReviewRow {
  id: string;
  productId: string;
  productName: string | null;
  rating: number;
  title: string;
  body: string;
  displayName: string;
  email: string | null;
  variant: string | null;
  status: 'pending' | 'published' | 'rejected';
  reply: string | null;
  moderationNote: string | null;
  moderatedBy: string | null;
  createdAt: string;
}

const TABS = [
  ['pending', 'Do sprawdzenia'],
  ['published', 'Opublikowane'],
  ['rejected', 'Odrzucone'],
  ['all', 'Wszystkie'],
] as const;
const STATUS_PL = { pending: 'do sprawdzenia', published: 'opublikowana', rejected: 'odrzucona' };

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const status = TABS.some(([v]) => v === sp.status) ? (sp.status as string) : 'pending';
  const data = await adminGet<{ items: ReviewRow[]; total: number }>(`/reviews?status=${status}`);
  return (
    <>
      <PageHeader
        title="Opinie"
        description="Opinie wyłącznie od klientów z wysłanym zamówieniem. Publikujesz każdą sam; negatywnych nie odrzucaj za to, że są negatywne (prawo UE) - tylko za treści niezgodne z regulaminem."
      />
      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-1 text-sm">
        {TABS.map(([value, label]) => (
          <a
            key={value}
            href={`/reviews?status=${value}`}
            aria-current={status === value ? 'page' : undefined}
            className={`rounded-pill px-3 py-1.5 ${status === value ? 'bg-tile text-ink font-medium' : 'text-ink-muted hover:text-ink'}`}
          >
            {label}
          </a>
        ))}
      </nav>
      {data.items.length === 0 ? (
        <EmptyState title="Brak opinii w tym widoku" />
      ) : (
        <div className="grid gap-4">
          {data.items.map((r) => (
            <Card key={r.id}>
              <div className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a href={`/products/${r.productId}`} className="font-medium hover:underline">
                    {r.productName ?? r.productId}
                  </a>
                  <Pill
                    tone={
                      r.status === 'published'
                        ? 'active'
                        : r.status === 'rejected'
                          ? 'danger'
                          : 'warn'
                    }
                  >
                    {STATUS_PL[r.status]}
                  </Pill>
                </div>
                <p className="text-sm" aria-label={`Ocena ${String(r.rating)} na 5`}>
                  <span className="tracking-widest" aria-hidden>
                    {'★'.repeat(r.rating)}
                    <span className="text-ink-muted/40">{'★'.repeat(5 - r.rating)}</span>
                  </span>{' '}
                  {r.title ? <strong className="font-medium">{r.title}</strong> : null}
                </p>
                <p className="max-w-prose text-sm whitespace-pre-line">{r.body}</p>
                <p className="text-ink-muted text-xs">
                  {r.displayName} ({r.email ?? 'konto usunięte'}) · {r.variant ?? ''} ·{' '}
                  {dt(r.createdAt)}
                  {r.moderatedBy ? ` · moderacja: ${r.moderatedBy}` : ''}
                </p>
                <div className="grid gap-3 md:grid-cols-2">
                  <ActionForm
                    action={moderateReview.bind(null, r.id, 'published')}
                    submitLabel={r.status === 'published' ? 'Zapisz odpowiedź' : 'Opublikuj'}
                  >
                    <Field label="Publiczna odpowiedź sklepu (opcjonalnie)">
                      <Textarea
                        name="reply"
                        rows={2}
                        maxLength={2000}
                        defaultValue={r.reply ?? ''}
                      />
                    </Field>
                  </ActionForm>
                  {r.status === 'rejected' ? null : (
                    <ActionForm
                      action={moderateReview.bind(null, r.id, 'rejected')}
                      submitLabel="Nie publikuj"
                      submitVariant="danger"
                    >
                      <Field label="Powód (wewnętrzny)">
                        <Textarea
                          name="note"
                          rows={2}
                          maxLength={500}
                          required
                          defaultValue={r.moderationNote ?? ''}
                          placeholder="np. dane osobowe, wulgaryzmy, spam"
                        />
                      </Field>
                    </ActionForm>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
