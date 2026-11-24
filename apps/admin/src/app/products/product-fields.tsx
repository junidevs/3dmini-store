import { ATMOSPHERE_PRESETS, ATMOSPHERE_PRESET_IDS, isoToWarsawLocal } from '@3dmini/contracts';
import {
  Card,
  Checkbox,
  DatePicker,
  Field,
  Input,
  Select,
  TagsInput,
  Textarea,
} from '../../components/ui';
import type { AdminCategoryRow, AdminProduct } from '../../lib/api';
import { TypeEditionFields } from './type-edition-fields';

/** Common resin post-processing steps offered in the "Obróbka" dropdown (custom ones allowed). */
const POST_PROCESSING_STEPS = [
  'Mycie w IPA',
  'Mycie w wodzie',
  'Usuwanie podpór',
  'Utwardzanie UV',
  'Szlifowanie śladów po podporach',
  'Wypełnianie ubytków',
  'Podkład (primer)',
  'Malowanie ręczne',
  'Washe i drybrush',
  'Lakier matowy',
  'Lakier satynowy',
  'Kontrola jakości',
];

/** Production catalog entries offered in the "how it is made" selects. */
export interface CraftCatalog {
  printers: { id: string; name: string; model: string; active: boolean }[];
  resins: { id: string; brand: string; name: string; color: string; active: boolean }[];
}

/**
 * Select over the admin catalog. The stored value is the public label shown on the product page;
 * a value saved earlier that is no longer in the catalog stays selectable so nothing is lost.
 */
function CatalogSelect({
  name,
  current,
  options,
}: {
  name: string;
  current: string | undefined;
  options: { value: string; label: string }[];
}) {
  const known = options.some((o) => o.value === current);
  return (
    <Select name={name} defaultValue={current ?? ''}>
      <option value="">— nie pokazuj —</option>
      {current && !known ? <option value={current}>{current} (spoza katalogu)</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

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
  craft,
}: {
  product?: AdminProduct;
  categories: AdminCategoryRow[];
  craft: CraftCatalog;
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
          <TypeEditionFields
            types={TYPE_PL}
            defaultType={product?.productType ?? 'single'}
            defaultEdition={product?.editionSize ?? null}
          />
          <Field label="Dostępność">
            <Select name="availability" defaultValue={product?.availability ?? 'in_stock'}>
              {Object.entries(AVAILABILITY_PL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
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
              <Field label="Seria / kolekcja" hint="Np. Bestie Średniowiecza. Puste = bez serii.">
                <Input name={`${l}.series`} defaultValue={t?.[l]?.series ?? ''} maxLength={80} />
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

      <Card
        title="Jak to jest zrobione"
        description="Pokazywane na stronie produktu. Drukarki i żywice dodajesz w Produkcja → Drukarki i żywice."
        actions={
          <a
            href="/production/catalog"
            className="text-ink-muted hover:text-ink text-xs underline underline-offset-4"
          >
            Zarządzaj katalogiem
          </a>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Drukarka"
            hint={
              craft.printers.length === 0 ? 'Brak drukarek w katalogu - dodaj pierwszą.' : undefined
            }
          >
            <CatalogSelect
              name="craft.printer"
              current={product?.craftSpecs.printer}
              options={craft.printers
                .filter((p) => p.active || p.model === product?.craftSpecs.printer)
                .map((p) => ({ value: p.model, label: `${p.model} (${p.name})` }))}
            />
          </Field>
          <Field
            label="Żywica"
            hint={craft.resins.length === 0 ? 'Brak żywic w katalogu - dodaj pierwszą.' : undefined}
          >
            <CatalogSelect
              name="craft.resin"
              current={product?.craftSpecs.resin}
              options={craft.resins
                .filter((r) => r.active || `${r.brand} ${r.name}` === product?.craftSpecs.resin)
                .map((r) => ({
                  value: `${r.brand} ${r.name}`,
                  label: `${r.brand} ${r.name}${r.color ? ` · ${r.color}` : ''}`,
                }))}
            />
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
          <Field
            label="Obróbka"
            hint="Wybierz kroki z listy albo wpisz własny i naciśnij Enter (do 10, kolejność jak na stronie)."
          >
            <TagsInput
              name="craft.postProcessing"
              aria-label="Obróbka"
              defaultValue={product?.craftSpecs.postProcessing ?? []}
              suggestions={POST_PROCESSING_STEPS}
              max={10}
              maxLength={120}
            />
          </Field>
        </div>
      </Card>

      <Card
        title="Atmosfera strony produktu"
        description="Domyślnie z kategorii. Kolor produktu liczymy automatycznie ze zdjęcia głównego przy wgraniu; możesz go nadpisać."
      >
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Preset">
            <Select name="atmosphere.preset" defaultValue={product?.atmosphere?.preset ?? ''}>
              <option value="">Jak w kategorii</option>
              {ATMOSPHERE_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {ATMOSPHERE_PRESETS[id].label.pl}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Kolor produktu (#RRGGBB)" hint="Puste = automatycznie ze zdjęcia.">
            <Input
              name="atmosphere.color"
              defaultValue={product?.atmosphere?.color ?? ''}
              pattern="#[0-9A-Fa-f]{6}"
              placeholder="np. #B91C1C"
              maxLength={7}
              className="font-mono"
            />
          </Field>
          <Field label="Siła koloru produktu (%)" hint="0 = tylko kolory presetu, 35 = domyślnie.">
            <Input
              name="atmosphere.strength"
              type="number"
              min={0}
              max={100}
              defaultValue={Math.round((product?.atmosphere?.strength ?? 0.35) * 100)}
            />
          </Field>
        </div>
      </Card>

      <Card title="Harmonogram publikacji" description="Czas polski. Puste = bez ograniczeń.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Publikuj od">
            <DatePicker
              name="publishAt"
              mode="datetime"
              defaultValue={isoToWarsawLocal(product?.publishAt)}
            />
          </Field>
          <Field label="Ukryj od">
            <DatePicker
              name="unpublishAt"
              mode="datetime"
              defaultValue={isoToWarsawLocal(product?.unpublishAt)}
            />
          </Field>
        </div>
      </Card>
    </div>
  );
}
