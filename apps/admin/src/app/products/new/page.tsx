import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { Card, Field, Input, PageHeader, Select } from '../../../components/ui';
import { type AdminCategoryRow, adminGet } from '../../../lib/api';
import { createProduct } from '../actions';
import { type CraftCatalog, ProductFields } from '../product-fields';

export const metadata = { title: 'Nowy produkt' };

const fileInput =
  'border-line bg-bg text-ink file:rounded-pill file:bg-tile file:text-ink block w-full rounded-sm border px-3 py-2 text-sm file:mr-3 file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-medium';

export default async function NewProductPage() {
  await connection();
  const [categories, printers, resins] = await Promise.all([
    adminGet<AdminCategoryRow[]>('/categories'),
    adminGet<CraftCatalog['printers']>('/printers').catch(() => []),
    adminGet<CraftCatalog['resins']>('/resins').catch(() => []),
  ]);
  return (
    <>
      <PageHeader
        title="Nowy produkt"
        description="Wszystko w jednym kroku: treść, pierwszy wariant z ceną i stanem, zdjęcia i model 3D. Kolejne warianty i waluty dodasz po zapisaniu."
        back={{ href: '/products', label: 'Produkty' }}
      />
      <ActionForm action={createProduct} submitLabel="Utwórz produkt">
        <ProductFields categories={categories} craft={{ printers, resins }} />

        <Card
          title="Pierwszy wariant (opcjonalnie)"
          description="Każda kombinacja skali i wykończenia to osobny SKU. Cena brutto w PLN; EUR i USD ustawisz w zakładce Warianty."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="SKU">
              <Input name="variant.sku" placeholder="np. STORM-MAGE-32-U" maxLength={64} />
            </Field>
            <Field label="Skala">
              <Select name="variant.scaleMm" defaultValue="32">
                {[28, 32, 54, 75].map((s) => (
                  <option key={s} value={s}>
                    {s} mm
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Wykończenie">
              <Select name="variant.finish" defaultValue="unpainted">
                <option value="unpainted">Surowa żywica</option>
                <option value="painted">Malowana</option>
              </Select>
            </Field>
            <Field label="Cena PLN (brutto)">
              <Input name="variant.price" inputMode="decimal" placeholder="49,90" />
            </Field>
            <Field label="Stan początkowy (szt.)">
              <Input name="variant.stock" type="number" min={0} max={100000} placeholder="0" />
            </Field>
          </div>
        </Card>

        <Card
          title="Zdjęcia i model 3D"
          description="Zdjęcia JPG/PNG/WebP/AVIF (konwersja do WebP, max 2400 px). Model GLB (glTF 2.0) do 25 MB, metry, oś Y w górę. Opisy alternatywne i kolejność ustawisz w zakładce Media."
        >
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Zdjęcie główne" hint="Pierwszy obraz strony i plakat modelu 3D.">
              <input
                type="file"
                name="media.poster"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className={fileInput}
              />
            </Field>
            <Field label="Galeria" hint="Możesz zaznaczyć kilka plików (do 12).">
              <input
                type="file"
                name="media.images"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                className={fileInput}
              />
            </Field>
            <Field label="Model 3D (.glb)" hint="Podgląd 3D i AR w sklepie.">
              <input
                type="file"
                name="media.glb"
                accept=".glb,model/gltf-binary"
                className={fileInput}
              />
            </Field>
          </div>
        </Card>
      </ActionForm>
    </>
  );
}
