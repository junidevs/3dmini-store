import { ActionForm } from '../../../components/action-form';
import { PageHeader } from '../../../components/ui';
import { createCategory } from '../actions';
import { CategoryFields } from '../category-fields';

export const metadata = { title: 'Nowa kategoria' };

export default function NewCategoryPage() {
  return (
    <>
      <PageHeader title="Nowa kategoria" back={{ href: '/categories', label: 'Kategorie' }} />
      <ActionForm action={createCategory} submitLabel="Utwórz kategorię">
        <CategoryFields />
      </ActionForm>
    </>
  );
}
