'use client';

import { useActionState } from 'react';
import { SubmitButton } from '../../../components/action-form';
import { type ImportReport, importProducts } from '../../launch-actions';

/** CSV import with a mandatory dry run: the report shows what would change and every row error. */
export function ImportForm() {
  const [state, action] = useActionState<ImportReport, FormData>(importProducts, {
    ok: false,
    message: '',
  });
  const r = state.report;
  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1.5 text-sm">
        <span className="text-ink-muted text-xs font-medium">
          Plik CSV (UTF-8, przecinek lub średnik)
        </span>
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="border-line bg-bg h-10 rounded-sm border px-3 py-1.5 text-sm"
        />
      </label>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Tryb</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" value="check" defaultChecked /> Tylko sprawdź
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" value="write" /> Zapisz zmiany
        </label>
      </fieldset>
      <div className="flex items-center gap-3">
        <SubmitButton>Wyślij plik</SubmitButton>
        {state.message ? (
          <p role="status" className={`text-xs ${state.ok ? 'text-success' : 'text-danger'}`}>
            {state.message}
          </p>
        ) : null}
      </div>
      {r ? (
        <div className="border-line grid gap-2 rounded-md border p-4 text-sm">
          <p>
            Wierszy: <strong>{r.rows}</strong> · nowe produkty {r.plan.productsCreated} · zmienione{' '}
            {r.plan.productsUpdated} · nowe warianty {r.plan.variantsCreated} · zmienione warianty{' '}
            {r.plan.variantsUpdated}
          </p>
          {r.errors.length ? (
            <ul className="text-danger grid max-h-64 gap-1 overflow-y-auto font-mono text-xs">
              {r.errors.map((e) => (
                <li key={`${e.row}-${e.message}`}>
                  wiersz {e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
