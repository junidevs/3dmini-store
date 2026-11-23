'use client';

import { useState } from 'react';
import { Field, Input, Select } from '../../components/ui';

/**
 * Product type + edition size. The size only applies to a numbered limited edition: the field is
 * enabled (and required) for that type and disabled otherwise, so a value can never be dropped
 * silently on save.
 */
export function TypeEditionFields({
  types,
  defaultType,
  defaultEdition,
}: {
  types: Record<string, string>;
  defaultType: string;
  defaultEdition: number | null;
}) {
  const [type, setType] = useState(defaultType);
  const limited = type === 'limited';
  return (
    <>
      <Field label="Typ produktu">
        <Select name="productType" value={type} onValueChange={setType}>
          {Object.entries(types).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Nakład (szt.)"
        hint={
          limited
            ? 'Liczba numerowanych egzemplarzy (certyfikat „n / N”).'
            : 'Dostępne po wybraniu typu „Edycja limitowana (numerowana)”.'
        }
      >
        <Input
          name="editionSize"
          type="number"
          min={1}
          max={100000}
          required={limited}
          disabled={!limited}
          placeholder={limited ? 'np. 150' : '—'}
          defaultValue={defaultEdition ?? ''}
          className="disabled:cursor-not-allowed disabled:opacity-50"
        />
      </Field>
    </>
  );
}
