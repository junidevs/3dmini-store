import { PRODUCT_CSV_HEADER } from '@3dmini/contracts';
import { Card, LinkButton, PageHeader } from '../../../components/ui';
import { ImportForm } from './import-form';

export const metadata = { title: 'Import i eksport CSV' };

/** Bulk catalog edit through CSV (S10): export, edit in a spreadsheet, check, import. */
export default function ProductImportPage() {
  return (
    <>
      <PageHeader
        title="Import i eksport CSV"
        description="Jeden wiersz = jeden wariant. Produkty łączone po product_slug, warianty po SKU. Ceny w złotych/euro/dolarach brutto (np. 49,00), puste pole = bez zmian. Zmiany cen zapisują historię (Omnibus), zmiany stanu - ruch magazynowy „korekta”."
        back={{ href: '/products', label: 'Produkty' }}
        actions={
          <LinkButton href="/api/products-csv" variant="secondary">
            Pobierz aktualny katalog (CSV)
          </LinkButton>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card title="Importuj">
          <ImportForm />
        </Card>
        <Card title="Kolumny">
          <ul className="grid gap-1 font-mono text-xs">
            {PRODUCT_CSV_HEADER.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          <p className="text-ink-muted mt-4 text-xs">
            product_type: single, kit, bundle, base, spare_part, limited · availability: in_stock,
            made_to_order, preorder · status: draft, active, archived · scale_mm: 28, 32, 54, 75 ·
            finish: unpainted, painted. Opisy, media i specyfikację druku uzupełnisz w edycji
            produktu.
          </p>
        </Card>
      </div>
    </>
  );
}
