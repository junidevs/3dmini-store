import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { Card, Field, Input, PageHeader, Textarea } from '../../../components/ui';
import { adminGet } from '../../../lib/api';
import { deleteCannedReply, saveCannedReply } from '../../launch-actions';

export const metadata = { title: 'Gotowe odpowiedzi' };

interface Reply {
  id: string;
  title: string;
  body: string;
}

/** Canned replies for tickets (MASTER_PROMPT <support>). */
export default async function RepliesPage() {
  await connection();
  const replies = await adminGet<Reply[]>('/canned-replies');
  return (
    <>
      <PageHeader
        title="Gotowe odpowiedzi"
        description="Szablony wstawiane jednym kliknięciem w odpowiedzi na zgłoszenie. Przed wysłaniem zawsze można je poprawić."
        back={{ href: '/tickets', label: 'Zgłoszenia' }}
      />
      <div className="grid gap-4">
        {replies.map((r) => (
          <Card key={r.id}>
            <ActionForm action={saveCannedReply} submitLabel="Zapisz">
              <input type="hidden" name="id" value={r.id} />
              <Field label="Nazwa">
                <Input name="title" required maxLength={80} defaultValue={r.title} />
              </Field>
              <Field label="Treść">
                <Textarea name="body" required maxLength={5000} rows={5} defaultValue={r.body} />
              </Field>
            </ActionForm>
            <div className="mt-3">
              <ActionForm
                action={deleteCannedReply}
                inline
                submitLabel="Usuń"
                submitVariant="danger"
                confirmMessage="Usunąć tę odpowiedź?"
              >
                <input type="hidden" name="id" value={r.id} />
              </ActionForm>
            </div>
          </Card>
        ))}
        <Card title="Nowa odpowiedź">
          <ActionForm action={saveCannedReply} submitLabel="Dodaj" resetOnSuccess>
            <input type="hidden" name="id" value="new" />
            <Field label="Nazwa">
              <Input name="title" required maxLength={80} />
            </Field>
            <Field label="Treść">
              <Textarea name="body" required maxLength={5000} rows={5} />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
