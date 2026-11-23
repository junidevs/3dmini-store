import { adminUpstream } from '../../../../../lib/api';

const FILES = new Set(['orders.csv', 'refunds.csv', 'vat.csv', 'packaging.csv']);

/** Accountant CSV downloads (owner only, enforced by the api). */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ month: string; file: string }> },
): Promise<Response> {
  const { month, file } = await params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !FILES.has(file)) {
    return new Response('Not found', { status: 404 });
  }
  const upstream = await adminUpstream(`/v1/admin/finance/${month}/${file}`, { method: 'GET' });
  const headers = new Headers({ 'cache-control': 'private, no-store' });
  for (const name of ['content-type', 'content-disposition']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
