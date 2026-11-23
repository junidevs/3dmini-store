import { formatMoney } from '@3dmini/contracts';
import { Box, Plus } from 'lucide-react';
import { connection } from 'next/server';
import {
  EmptyState,
  Input,
  LinkButton,
  PageHeader,
  Pill,
  Select,
  Table,
  Td,
  Th,
} from '../../components/ui';
import { type AdminCategoryRow, type AdminProductRow, adminGet } from '../../lib/api';
import { TYPE_PL } from './product-fields';

export const metadata = { title: 'Produkty' };

const STATUS_LABEL = { draft: 'szkic', active: 'aktywny', archived: 'archiwum' } as const;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; deleted?: string }>;
}) {
  await connection();
  const sp = await searchParams;
  const query = new URLSearchParams({ limit: '100' });
  if (sp.q) query.set('q', sp.q.slice(0, 100));
  if (sp.status && ['draft', 'active', 'archived'].includes(sp.status))
    query.set('status', sp.status);
  if (sp.category && /^[0-9a-f-]{36}$/.test(sp.category)) query.set('category', sp.category);
  const [data, categories] = await Promise.all([
    adminGet<{ items: AdminProductRow[]; total: number }>(`/products?${query.toString()}`),
    adminGet<AdminCategoryRow[]>('/categories'),
  ]);
  return (
    <>
      <PageHeader
        title="Produkty"
        description={`${data.total} w katalogu. Edytuj treść, warianty, ceny, stany, zdjęcia i modele 3D.`}
        actions={
          <>
            <LinkButton href="/products/import" variant="secondary">
              Import / eksport CSV
            </LinkButton>
            <LinkButton href="/products/new">
              <Plus size={16} aria-hidden /> Nowy produkt
            </LinkButton>
          </>
        }
      />
      {sp.deleted ? <p className="text-success mb-4 text-sm">Usunięto szkic produktu.</p> : null}
      <form className="mb-5 flex flex-wrap gap-2" role="search">
        <Input
          name="q"
          defaultValue={sp.q}
          placeholder="Szukaj po nazwie lub kluczu…"
          className="max-w-xs"
        />
        <Select name="status" defaultValue={sp.status ?? ''} className="max-w-44">
          <option value="">Wszystkie statusy</option>
          <option value="active">Aktywne</option>
          <option value="draft">Szkice</option>
          <option value="archived">Archiwum</option>
        </Select>
        <Select name="category" defaultValue={sp.category ?? ''} className="max-w-52">
          <option value="">Wszystkie kategorie</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.namePl ?? c.key}
            </option>
          ))}
        </Select>
        <button
          className="border-line bg-surface hover:bg-tile rounded-pill h-10 border px-4 text-sm"
          type="submit"
        >
          Filtruj
        </button>
      </form>
      {data.items.length === 0 ? (
        <EmptyState title="Brak produktów">
          <a className="underline" href="/products/new">
            Dodaj pierwszy produkt
          </a>
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Produkt</Th>
              <Th>Status</Th>
              <Th>Typ</Th>
              <Th className="text-right">Warianty</Th>
              <Th className="text-right">Stan / rez.</Th>
              <Th className="text-right">Cena od</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.id} className="hover:bg-tile/50">
                <Td>
                  <a href={`/products/${p.id}`} className="flex items-center gap-3">
                    <span className="bg-tile grid h-12 w-10 shrink-0 place-items-center overflow-hidden rounded-sm">
                      {p.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail
                        <img src={p.posterUrl} alt="" className="h-full w-full object-cover" />
                      ) : null}
                    </span>
                    <span className="grid">
                      <span className="font-medium">{p.name ?? p.key}</span>
                      <span className="text-ink-muted flex items-center gap-2 text-xs">
                        {p.categoryName}
                        {p.hasModel ? (
                          <span className="inline-flex items-center gap-1" title="Ma model 3D">
                            <Box size={12} aria-hidden /> 3D
                          </span>
                        ) : null}
                        {p.isPlaceholder ? <Pill tone="demo">demo</Pill> : null}
                      </span>
                    </span>
                  </a>
                </Td>
                <Td>
                  <Pill tone={p.status}>{STATUS_LABEL[p.status]}</Pill>
                </Td>
                <Td className="text-ink-muted">{TYPE_PL[p.productType] ?? p.productType}</Td>
                <Td className="text-right">{p.variants}</Td>
                <Td className="text-right">
                  {p.onHand} <span className="text-ink-muted">/ {p.reserved}</span>
                </Td>
                <Td className="text-right">
                  {p.minPricePln === null
                    ? '—'
                    : formatMoney({ amountMinor: p.minPricePln, currency: 'PLN' }, 'pl-PL')}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
