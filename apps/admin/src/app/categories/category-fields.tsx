import {
  ATMOSPHERE_PRESETS,
  ATMOSPHERE_PRESET_IDS,
  type ThemeTokens,
  isoToWarsawLocal,
} from '@3dmini/contracts';
import { ThemeEditor } from '../../components/theme-editor';
import { Card, Checkbox, DatePicker, Field, Input, Select, Textarea } from '../../components/ui';
import type { AdminCategory } from '../../lib/api';

export function CategoryFields({ category }: { category?: AdminCategory }) {
  const t = category?.translations;
  return (
    <div className="grid gap-6">
      <Card title="Podstawowe">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Klucz" hint="Używany przez bloki stron (np. medieval).">
            <Input name="key" defaultValue={category?.key} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
          </Field>
          <Field label="Kolejność w menu">
            <Input name="position" type="number" min={0} defaultValue={category?.position ?? 0} />
          </Field>
          <Field
            label="Atmosfera stron produktów"
            hint="Światło sceny 3D, efekt tła i żarzące się etykiety kategorii."
          >
            <Select name="atmosphere" defaultValue={category?.atmosphere ?? 'neutral-studio'}>
              {ATMOSPHERE_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {ATMOSPHERE_PRESETS[id].label.pl}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Krój nagłówków (opcjonalnie)" hint="forge = Big Shoulders">
            <Input name="themeKey" defaultValue={category?.themeKey ?? ''} maxLength={40} />
          </Field>
          <Field label="Publikuj od">
            <DatePicker
              name="publishAt"
              mode="datetime"
              defaultValue={isoToWarsawLocal(category?.publishAt)}
            />
          </Field>
          <Field label="Ukryj od">
            <DatePicker
              name="unpublishAt"
              mode="datetime"
              defaultValue={isoToWarsawLocal(category?.unpublishAt)}
            />
          </Field>
          <div className="grid content-end pb-2">
            <Checkbox
              name="isPlaceholder"
              label="Treść demonstracyjna"
              defaultChecked={category?.isPlaceholder ?? false}
            />
          </div>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        {(['pl', 'en'] as const).map((l) => (
          <Card key={l} title={l === 'pl' ? 'Polski' : 'Angielski'}>
            <div className="grid gap-4">
              <Field label="Nazwa">
                <Input name={`${l}.name`} defaultValue={t?.[l]?.name} required maxLength={160} />
              </Field>
              <Field label="Adres (slug)">
                <Input
                  name={`${l}.slug`}
                  defaultValue={t?.[l]?.slug}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                />
              </Field>
              <Field label="Opis">
                <Textarea name={`${l}.description`} defaultValue={t?.[l]?.description} rows={4} />
              </Field>
            </div>
          </Card>
        ))}
      </div>
      <Card
        title="Motyw kategorii"
        description="Kolory strony kategorii i jej produktów. Zapis jest blokowany poniżej WCAG 2.2 AA."
      >
        <ThemeEditor
          initial={(category?.theme as ThemeTokens | null) ?? null}
          name={t?.pl?.name ?? ''}
        />
      </Card>
    </div>
  );
}
