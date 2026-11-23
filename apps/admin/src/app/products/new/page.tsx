import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { PageHeader } from '../../../components/ui';
import { type AdminCategoryRow, adminGet } from '../../../lib/api';
import { createProduct } from '../actions';
import { ProductFields } from '../product-fields';

export const metadata = { title: 'Nowy produkt' };

export default async function NewProductPage() {
  await connection();
  const categories = await adminGet<AdminCategoryRow[]>('/categories');
  return (
    <>
      <PageHeader
        title="Nowy produkt"
        description="Po zapisaniu dodasz warianty (skala, wykończenie), ceny, stany, zdjęcia i model 3D."
        back={{ href: '/products', label: 'Produkty' }}
      />
      <ActionForm action={createProduct} submitLabel="Utwórz produkt">
        <ProductFields categories={categories} />
      </ActionForm>
    </>
  );
}
