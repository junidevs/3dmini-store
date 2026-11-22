import { formatMoney } from '@3dmini/contracts';
import { Badge } from '@3dmini/ui';
import { connection } from 'next/server';
import { type AdminProduct, adminGet } from '../../lib/api';

export const metadata = { title: 'Produkty' };

export default async function ProductsPage() {
  await connection();
  const products = await adminGet<AdminProduct[]>('/products');
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold">Produkty</h1>
        <p className="text-ink-muted">{products.length} pozycji. Dodawanie i edycja - etap S1.</p>
      </header>
      <div className="border-line bg-surface overflow-x-auto rounded-md border">
        <table className="tabular w-full text-left">
          <thead className="bg-tile text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Nazwa
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Typ
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Dostępność
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Warianty
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Stan / rez.
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Cena od (PLN)
              </th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {products.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3">
                  <span className="font-semibold">{p.name}</span>{' '}
                  {p.isPlaceholder ? <Badge tone="outline">demo</Badge> : null}
                  <div className="text-ink-muted font-mono text-xs">{p.slug}</div>
                </td>
                <td className="px-4 py-3">{p.productType}</td>
                <td className="px-4 py-3">{p.availability}</td>
                <td className="px-4 py-3 text-right">{p.variants}</td>
                <td className="px-4 py-3 text-right">
                  {p.onHand} / {p.reserved}
                </td>
                <td className="px-4 py-3 text-right">
                  {p.minPricePln === null
                    ? '-'
                    : formatMoney({ amountMinor: p.minPricePln, currency: 'PLN' }, 'pl-PL')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
