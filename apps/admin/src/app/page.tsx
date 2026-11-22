import { connection } from 'next/server';
import { type Summary, adminGet } from '../lib/api';

function Card({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="border-line bg-surface rounded-md border p-5">
      <p className="text-ink-muted">{label}</p>
      <p className="tabular mt-2 text-3xl font-semibold">{value}</p>
      {hint ? <p className="text-ink-muted mt-1 text-xs">{hint}</p> : null}
    </div>
  );
}

export default async function Dashboard() {
  await connection();
  const s = await adminGet<Summary>('/summary');
  const c = s.launchChecklist;
  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-semibold">Pulpit</h1>
        <p className="text-ink-muted">Stan sklepu i lista rzeczy do uzupełnienia przed startem.</p>
      </header>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card label="Produkty" value={s.products} />
        <Card label="Kategorie" value={s.categories} />
        <Card label="Sztuki na stanie" value={s.stock.onHand} />
        <Card label="Zarezerwowane" value={s.stock.reserved} hint="Rezerwacje koszyków (S4)" />
      </section>
      <section className="border-line bg-surface rounded-md border p-5">
        <h2 className="text-lg font-semibold">Lista startowa: placeholdery</h2>
        <p className="text-ink-muted mb-4">
          Publikacja produkcyjna jest zablokowana, dopóki opublikowane treści są oznaczone jako
          placeholder.
        </p>
        <ul className="tabular grid gap-2">
          <li>
            Produkty demonstracyjne: <strong>{c.placeholderProducts}</strong>
          </li>
          <li>
            Kategorie demonstracyjne: <strong>{c.placeholderCategories}</strong>
          </li>
          <li>
            Opublikowane strony z treścią demo: <strong>{c.placeholderPublishedPages}</strong>
          </li>
        </ul>
        <p className={`mt-4 font-semibold ${c.ready ? 'text-success' : 'text-danger'}`}>
          {c.ready ? 'Gotowe do startu.' : 'Nie gotowe do startu - uzupełnij prawdziwe treści.'}
        </p>
      </section>
    </div>
  );
}
