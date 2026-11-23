import { adminUpstream } from '../../../../lib/api';

/** Serves product media (images, GLB) from the api for previews inside the admin. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
  const { key } = await params;
  if (key.some((p) => p === '..' || p.includes('\\'))) {
    return new Response('Not found', { status: 404 });
  }
  const upstream = await adminUpstream(`/v1/media/${key.map(encodeURIComponent).join('/')}`, {
    method: 'GET',
  });
  const headers = new Headers();
  for (const name of ['content-type', 'content-length', 'cache-control']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('x-content-type-options', 'nosniff');
  return new Response(upstream.body, { status: upstream.status, headers });
}
