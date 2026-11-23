import { isoToWarsawLocal } from '@3dmini/contracts';
import { Card, Checkbox, Field, Input, Select, Textarea } from '../../components/ui';
import type { AdminCategoryRow, AdminProduct } from '../../lib/api';

export const TYPE_PL: Record<string, string> = {
  single: 'Pojedyncza figurka',
  kit: 'Zestaw wieloczęściowy',
  bundle: 'Pakiet',
  base: 'Podstawka',
  spare_part: 'Część zamienna',
  limited: 'Edycja limitowana (numerowana)',
};
export const AVAILABILITY_PL: Record<string, string> = {
  in_stock: 'Na stanie',
  made_to_order: 'Na zamówienie (druk po zakupie)',
  preorder: 'Przedsprzedaż',
};
export const STATUS_PL: Record<string, string> = {
  draft: 'Szkic (niewidoczny)',
  active: 'Aktywny (w sklepie)',
  archived: 'Archiwum',
};

/** All product fields as uncontrolled inputs (shared by "new" and "edit"). */
export function ProductFields({
  product,
  categories,
}: {
  product?: AdminProduct;
  categories: AdminCategoryRow[];
}) {
  const t = product?.translations;
  return (
    <div className="grid gap-6">
      <Card title="Podstawowe" description="Typ, dostępność i widoczność w sklepie.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Status">
            <Select name="status" defaultValue={product?.status ?? 'draft'}>
              {Object.entries(STATUS_PL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Kategoria">
            <Select
              name="categoryId"
              defaultValue={product?.categoryId ?? categories[0]?.id}
              required
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.namePl ?? c.key}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Klucz (URL-niezależny)" hint="Puste = z nazwy angielskiej.">
            <Input
              name="key"
              defaultValue={product?.key}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              placeholder="np. storm-mage"
            />
          </Field>
          <Field label="Typ produktu">
            <Select name="productType" defaultValue={product?.productType ?? 'single'}>
              {Object.entries(TYPE_PL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dostępność">
            <Select name="availability" defaultValue={product?.availability ?? 'in_stock'}>
              {Object.entries(AVAILABILITY_PL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nakład (tylko edycja limitowana)">
            <Input
              name="editionSize"
              type="number"
              min={0}
              defaultValue={product?.editionSize ?? ''}
            />
          </Field>
          <Field label="Liczba części">
            <Input
              name="partCount"
              type="number"
              min={1}
              max={500}
              defaultValue={product?.partCount ?? 1}
            />
          </Field>
          <Field label="Kolejność w kategorii">
            <Input name="position" type="number" min={0} defaultValue={product?.position ?? 0} />
          </Field>
          <div className="grid content-end gap-2 pb-1">
            <Checkbox
              name="assemblyRequired"
              label="Wymaga składania"
              defaultChecked={product?.assemblyRequired ?? false}
            />
            <Checkbox
              name="isPlaceholder"
              label="Treść demonstracyjna"
              defaultChecked={product?.isPlaceholder ?? false}
            />
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {(['pl', 'en'] as const).map((l) => (
          <Card key={l} title={l === 'pl' ? 'Treść - polski' : 'Treść - angielski'}>
            <div className="grid gap-4">
              <Field label="Nazwa">
                <Input name={`${l}.name`} defaultValue={t?.[l]?.name} required maxLength={160} />
              </Field>
              <Field label="Adres (slug)" hint="Puste = wygenerowany z nazwy.">
                <Input
                  name={`${l}.slug`}
                  defaultValue={t?.[l]?.slug}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                />
              </Field>
              <Field label="Opis">
                <Textarea
                  name={`${l}.description`}
                  defaultValue={t?.[l]?.description}
                  rows={6}
                  maxLength={5000}
                />
              </Field>
            </div>
          </Card>
        ))}
      </div>

      <Card title="Jak to jest zrobione" description="Pokazywane na stronie produktu.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Drukarka">
            <Input
              name="craft.printer"
              defaultValue={product?.craftSpecs.printer}
              maxLength={120}
            />
          </Field>
          <Field label="Żywica">
            <Input name="craft.resin" defaultValue={product?.craftSpecs.resin} maxLength={120} />
          </Field>
          <Field label="Wysokość warstwy (µm)">
            <Input
              name="craft.layerHeightMicrons"
              type="number"
              min={0}
              max={200}
              defaultValue={product?.craftSpecs.layerHeightMicrons ?? ''}
            />
          </Field>
          <Field label="Obróbka" hint="Kroki oddzielone przecinkami.">
            <Input
              name="craft.postProcessing"
              defaultValue={product?.craftSpecs.postProcessing?.join(', ')}
            />
          </Field>
        </div>
      </Card>

      <Card title="Harmonogram publikacji" description="Czas polski. Puste = bez ograniczeń.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Publikuj od">
            <Input
              name="publishAt"
              type="datetime-local"
              defaultValue={isoToWarsawLocal(product?.publishAt)}
            />
          </Field>
          <Field label="Ukryj od">
            <Input
              name="unpublishAt"
              type="datetime-local"
              defaultValue={isoToWarsawLocal(product?.unpublishAt)}
            />
          </Field>
        </div>
      </Card>
    </div>
  );
}
