import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ActionForm, SubmitButton } from '../../../components/action-form';
import { BlockEditor } from '../../../components/block-editor';
import { Card, PageHeader, Pill, Table, Td, Th } from '../../../components/ui';
import { AdminApiError, type AdminCategoryRow, adminGet } from '../../../lib/api';
import { restoreVersion, saveDraft } from '../actions';

export const metadata = { title: 'Edycja strony' };

interface Version {
  id: string;
  locale: string;
  version: number;
  status: 'draft' | 'published' | 'archived';
  blocks: (Record<string, unknown> & { type: string })[];
}

const STATUS_PL = { draft: 'szkic', published: 'opublikowana', archived: 'archiwum' } as const;

export default async function PageEditor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ locale?: string }>;
}) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const locale = sp.locale === 'en' ? 'en' : 'pl';
  let page: { id: string; key: string; versions: Version[] };
  try {
    page = await adminGet(`/pages/${id}`);
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 404) notFound();
    throw error;
  }
  const categories = await adminGet<AdminCategoryRow[]>('/categories');
  const versions = page.versions.filter((v) => v.locale === locale);
  const working =
    versions.find((v) => v.status === 'draft') ?? versions.find((v) => v.status === 'published');
  return (
    <>
      <PageHeader
        title={page.key}
        description="Edytujesz szkic. Przycisk Opublikuj zapisuje i od razu podmienia stronę w sklepie."
        back={{ href: '/pages', label: 'Strony' }}
      />
      <nav className="border-line mb-6 flex gap-6 border-b text-sm" aria-label="Język">
        {(['pl', 'en'] as const).map((l) => (
          <a
            key={l}
            href={`/pages/${id}?locale=${l}`}
            aria-current={locale === l ? 'page' : undefined}
            className={`-mb-px border-b-2 pb-3 ${locale === l ? 'border-ink font-medium' : 'text-ink-muted border-transparent'}`}
          >
            {l === 'pl' ? 'Polski' : 'English'}
          </a>
        ))}
      </nav>
      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card
          title="Bloki"
          description={
            working ? `Wersja ${working.version} (${STATUS_PL[working.status]})` : 'Brak treści'
          }
        >
          <ActionForm action={saveDraft.bind(null, id, locale)} key={working?.id ?? 'new'}>
            <BlockEditor
              initial={working?.blocks ?? []}
              categories={categories.map((c) => ({ key: c.key, name: c.namePl ?? c.key }))}
            />
            <div className="border-line flex gap-2 border-t pt-4">
              <SubmitButton variant="secondary">Zapisz szkic</SubmitButton>
              <button
                name="intent"
                value="publish"
                type="submit"
                className="bg-accent text-accent-ink rounded-pill h-10 px-5 text-sm font-medium"
              >
                Opublikuj
              </button>
            </div>
          </ActionForm>
        </Card>
        <Card title="Historia wersji">
          <Table>
            <thead>
              <tr>
                <Th>Wersja</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id}>
                  <Td>v{v.version}</Td>
                  <Td>
                    <Pill
                      tone={
                        v.status === 'published'
                          ? 'active'
                          : v.status === 'draft'
                            ? 'warn'
                            : 'draft'
                      }
                    >
                      {STATUS_PL[v.status]}
                    </Pill>
                  </Td>
                  <Td>
                    {v.status === 'archived' ? (
                      <ActionForm
                        action={restoreVersion.bind(null, id, v.id)}
                        submitLabel="Przywróć"
                        submitVariant="secondary"
                        inline
                      >
                        {null}
                      </ActionForm>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
