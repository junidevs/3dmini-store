import { adminUpstream } from '../../../../lib/api';

/** Private evidence (claim photos) for staff only; never cached, never on the public media route. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
  const { key } = await params;
  if (key[0] !== 'private' || key.some((p) => p === '..' || p.includes('\\'))) {
    return new Response('Not found', { status: 404 });
  }
  const upstream = await adminUpstream(`/v1/admin/files/${key.map(encodeURIComponent).join('/')}`, {
    method: 'GET',
  });
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  });
  const type = upstream.headers.get('content-type');
  if (type) headers.set('content-type', type);
  return new Response(upstream.body, { status: upstream.status, headers });
}
