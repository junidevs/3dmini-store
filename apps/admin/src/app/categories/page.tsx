import { Plus } from 'lucide-react';
import { connection } from 'next/server';
import { LinkButton, PageHeader, Pill, Table, Td, Th } from '../../components/ui';
import { type AdminCategoryRow, adminGet } from '../../lib/api';

export const metadata = { title: 'Kategorie' };

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  await connection();
  const [rows, sp] = await Promise.all([adminGet<AdminCategoryRow[]>('/categories'), searchParams]);
  return (
    <>
      <PageHeader
        title="Kategorie i motywy"
        description="Ery i frakcje: nazwy PL/EN, kolejność w menu, harmonogram i własne motywy kolorystyczne."
        actions={
          <LinkButton href="/categories/new">
            <Plus size={16} aria-hidden /> Nowa kategoria
          </LinkButton>
        }
      />
      {sp.deleted ? <p className="text-success mb-4 text-sm">Usunięto kategorię.</p> : null}
      <Table>
        <thead>
          <tr>
            <Th>Nazwa</Th>
            <Th>Klucz</Th>
            <Th className="text-right">Produkty</Th>
            <Th className="text-right">Kolejność</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-tile/50">
              <Td>
                <a href={`/categories/${c.id}`} className="font-medium">
                  {c.namePl ?? c.key}
                </a>{' '}
                {c.themeKey ? <Pill tone="warn">motyw {c.themeKey}</Pill> : null}{' '}
                {c.isPlaceholder ? <Pill tone="demo">demo</Pill> : null}
              </Td>
              <Td className="text-ink-muted font-mono text-xs">{c.key}</Td>
              <Td className="text-right">{c.products}</Td>
              <Td className="text-right">{c.position}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
