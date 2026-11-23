import { CheckCircle2, Circle } from 'lucide-react';
import { connection } from 'next/server';
import { Card, PageHeader } from '../../components/ui';
import { type AdminProductRow, type AdminSetting, type Summary, adminGet } from '../../lib/api';

export const metadata = { title: 'Lista startowa' };

function Item({
  done,
  title,
  hint,
  href,
}: {
  done: boolean;
  title: string;
  hint?: string;
  href?: string;
}) {
  return (
    <li className="flex items-start gap-3 py-3">
      {done ? (
        <CheckCircle2 size={18} className="text-success mt-0.5 shrink-0" />
      ) : (
        <Circle size={18} className="text-ink-muted mt-0.5 shrink-0" />
      )}
      <div>
        <p className={`text-sm ${done ? 'text-ink-muted line-through' : 'font-medium'}`}>
          {href ? <a href={href}>{title}</a> : title}
        </p>
        {hint ? <p className="text-ink-muted text-xs">{hint}</p> : null}
      </div>
    </li>
  );
}

export default async function ChecklistPage() {
  await connection();
  const [summary, demo, settings] = await Promise.all([
    adminGet<Summary>('/summary'),
    adminGet<{ items: AdminProductRow[] }>('/products?limit=100'),
    adminGet<AdminSetting[]>('/settings'),
  ]);
  const c = summary.launchChecklist;
  const brand = settings.find((s) => s.key === 'brand.name')?.value;
  const demoProducts = demo.items.filter((p) => p.isPlaceholder);
  const withoutModel = demo.items.filter((p) => p.status === 'active' && !p.hasModel);
  return (
    <>
      <PageHeader
        title="Lista startowa"
        description="Co zostało do zrobienia przed uruchomieniem sprzedaży. Publikacja produkcyjna jest blokowana, dopóki w sklepie są treści demonstracyjne."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Treści">
          <ul className="divide-line divide-y">
            <Item
              done={c.placeholderProducts === 0}
              title={`Produkty demonstracyjne: ${c.placeholderProducts}`}
              hint="Zastąp prawdziwymi produktami albo odznacz Treść demonstracyjna po uzupełnieniu."
              href="/products"
            />
            <Item
              done={c.placeholderCategories === 0}
              title={`Kategorie demonstracyjne: ${c.placeholderCategories}`}
              href="/categories"
            />
            <Item
              done={c.placeholderPublishedPages === 0}
              title={`Opublikowane strony z treścią demo: ${c.placeholderPublishedPages}`}
              hint="W tym regulamin i polityki oznaczone DRAFT - wymagają tekstów od prawnika."
              href="/pages"
            />
            <Item
              done={withoutModel.length === 0}
              title={`Aktywne produkty bez modelu 3D: ${withoutModel.length}`}
              hint="Strona produktu działa bez 3D (zdjęcie), ale model zwiększa konwersję."
            />
            <Item
              done={brand !== '3dmini-store' && brand !== '3dmini'}
              title="Nazwa marki ustawiona"
              hint={`Obecnie: ${String(brand)}`}
              href="/settings"
            />
          </ul>
        </Card>
        <Card title="Konta i rejestracje (właściciel)">
          <ul className="divide-line divide-y">
            <Item
              done={false}
              title="Dane firmy: nazwa, NIP, REGON, adres zwrotów"
              hint="MASTER_PROMPT REGISTRATIONS - wpisywane jako [XXXXX] do czasu uzupełnienia."
            />
            <Item done={false} title="Rejestracja BDO (opakowania, Polska)" href="/markets" />
            <Item
              done={false}
              title="Stripe (klucze live), Furgonetka, Fakturownia, Brevo"
              hint="Lokalnie działają atrapy - patrz docs/setup/accounts.md."
            />
            <Item
              done={false}
              title="Domena, Cloudflare, serwer (Terraform)"
              hint="docs/setup/deploy.md"
            />
            <Item
              done={false}
              title="Teksty prawne zatwierdzone przez prawnika"
              hint="Regulamin, polityka prywatności, odstąpienie, reklamacje."
            />
          </ul>
        </Card>
        {demoProducts.length > 0 ? (
          <Card title="Produkty do uzupełnienia" className="lg:col-span-2">
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {demoProducts.map((p) => (
                <li key={p.id}>
                  <a href={`/products/${p.id}`} className="hover:underline">
                    {p.name ?? p.key}
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
