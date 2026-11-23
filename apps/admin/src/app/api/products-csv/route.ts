import { adminUpstream } from '../../../lib/api';

/** Product CSV export download (content/ops roles, checked by the api). */
export async function GET(): Promise<Response> {
  const upstream = await adminUpstream('/v1/admin/products.csv', { method: 'GET' });
  if (!upstream.ok) return new Response('Brak dostępu', { status: upstream.status });
  return new Response(upstream.body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="produkty.csv"',
      'cache-control': 'no-store',
    },
  });
}
