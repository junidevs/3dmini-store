import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { Card, PageHeader } from '../../../components/ui';
import { AdminApiError, type AdminCategory, adminGet } from '../../../lib/api';
import { deleteCategory, updateCategory } from '../actions';
import { CategoryFields } from '../category-fields';

export const metadata = { title: 'Edycja kategorii' };

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let category: AdminCategory;
  try {
    category = await adminGet<AdminCategory>(`/categories/${id}`);
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 404) notFound();
    throw error;
  }
  return (
    <>
      <PageHeader
        title={category.translations.pl?.name ?? category.key}
        description={`Klucz: ${category.key}`}
        back={{ href: '/categories', label: 'Kategorie' }}
      />
      <div className="grid gap-6">
        <ActionForm action={updateCategory.bind(null, id)} submitLabel="Zapisz zmiany">
          <CategoryFields category={category} />
        </ActionForm>
        <Card title="Usuń kategorię" description="Możliwe tylko, gdy kategoria nie ma produktów.">
          <ActionForm
            action={deleteCategory.bind(null, id)}
            submitLabel="Usuń kategorię"
            submitVariant="danger"
            confirmMessage="Usunąć kategorię?"
            inline
          >
            {null}
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
