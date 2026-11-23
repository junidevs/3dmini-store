import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { PrintButton } from '../../../../components/print-button';
import { adminGet } from '../../../../lib/api';
import { dt } from '../../../../lib/format';

export const metadata = { title: 'List pakowy' };

interface Detail {
  id: string;
  number: string;
  createdAt: string;
  shipping: {
    method: { pl: string };
    address: {
      name: string;
      line1: string;
      line2?: string;
      postalCode: string;
      city: string;
      countryCode: string;
    };
    pickupPoint: { id?: string; name?: string } | null;
  };
  lines: {
    id: string;
    name: string;
    sku: string;
    scaleMm: number;
    finish: string;
    quantity: number;
    status: string;
    editionNumber: number | null;
  }[];
}

/** Packing slip without prices (gift-safe), with edition numbers and a check box per line. */
export default async function PackingSlip({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await adminGet<Detail>(`/orders/${id}`);
  const a = o.shipping.address;
  const lines = o.lines.filter((l) => l.status !== 'cancelled');
  return (
    <div className="bg-bg mx-auto grid max-w-2xl gap-6 p-8 print:p-0">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">List pakowy</h1>
          <p className="text-ink-muted font-mono text-sm">
            {o.number} · {dt(o.createdAt, false)}
          </p>
        </div>
        <PrintButton />
      </div>
      <section className="text-sm">
        <p className="text-ink-muted text-xs">Odbiorca</p>
        <p className="font-medium">{a.name}</p>
        <p>
          {a.line1}
          {a.line2 ? `, ${a.line2}` : ''}
        </p>
        <p>
          {a.postalCode} {a.city}, {a.countryCode}
        </p>
        <p className="text-ink-muted mt-1">
          {o.shipping.method.pl}
          {o.shipping.pickupPoint?.name ? ` · ${o.shipping.pickupPoint.name}` : ''}
        </p>
      </section>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-line border-b">
            <th className="py-2">✓</th>
            <th className="py-2">Produkt</th>
            <th className="py-2">SKU</th>
            <th className="py-2 text-right">Szt.</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="border-line border-b">
              <td className="py-2">☐</td>
              <td className="py-2">
                {l.name} · {l.scaleMm} mm · {l.finish === 'painted' ? 'malowana' : 'surowa'}
                {l.editionNumber ? ` · egz. nr ${l.editionNumber}` : ''}
              </td>
              <td className="py-2 font-mono text-xs">{l.sku}</td>
              <td className="py-2 text-right">{l.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-ink-muted text-xs">
        Model kolekcjonerski dla osób 14+, zawiera małe elementy. Zwrot w 14 dni: strona zamówienia
        → „Odstąp od umowy tutaj”.
      </p>
    </div>
  );
}
