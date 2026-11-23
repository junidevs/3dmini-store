import { connection } from 'next/server';
import { ActionForm } from '../../components/action-form';
import { Card, Field, Input, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { adminGet } from '../../lib/api';
import { createPage } from './actions';

export const metadata = { title: 'Strony' };

interface PageRow {
  id: string;
  key: string;
  published: string[];
  drafts: string[];
  isPlaceholder: boolean;
}

function keyLabel(key: string): string {
  if (key === 'home') return 'Strona główna';
  if (key.startsWith('category:')) return `Kategoria: ${key.slice(9)}`;
  if (key.startsWith('legal:')) return `Prawne: ${key.slice(6)}`;
  if (key.startsWith('help:')) return `Pomoc: ${key.slice(5)}`;
  return key;
}

export default async function PagesPage() {
  await connection();
  const pages = await adminGet<PageRow[]>('/pages');
  return (
    <>
      <PageHeader
        title="Strony"
        description="Strona główna, strony kategorii, treści prawne i pomoc - budowane z bloków. Szkic, publikacja i historia wersji."
      />
      <div className="grid gap-6">
        <Table>
          <thead>
            <tr>
              <Th>Strona</Th>
              <Th>Opublikowane</Th>
              <Th>Szkice</Th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => (
              <tr key={p.id} className="hover:bg-tile/50">
                <Td>
                  <a href={`/pages/${p.id}`} className="font-medium">
                    {keyLabel(p.key)}
                  </a>{' '}
                  {p.isPlaceholder ? <Pill tone="demo">demo</Pill> : null}
                  <div className="text-ink-muted font-mono text-xs">{p.key}</div>
                </Td>
                <Td>{p.published.join(', ').toUpperCase() || '—'}</Td>
                <Td>
                  {p.drafts.length ? (
                    <Pill tone="warn">{p.drafts.join(', ').toUpperCase()}</Pill>
                  ) : (
                    '—'
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <Card
          title="Nowa strona"
          description="Klucz: home, category:klucz-kategorii, legal:nazwa, help:nazwa lub własny (np. about)."
        >
          <ActionForm action={createPage} submitLabel="Utwórz" inline>
            <Field label="Klucz" className="w-72">
              <Input name="key" required pattern="[a-z0-9]+([:-][a-z0-9]+)*" placeholder="about" />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
