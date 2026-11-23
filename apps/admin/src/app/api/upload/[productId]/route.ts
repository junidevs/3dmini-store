import { adminUpstream } from '../../../../lib/api';

const MAX_BYTES = 26 * 1024 * 1024;

/**
 * Streams a multipart upload from the admin browser to the api (the api validates, re-encodes
 * images and checks GLB headers). Same-origin only: Next.js route handlers have no CSRF token,
 * so the Origin header must match the admin host.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const { productId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(productId))
    return Response.json({ title: 'Not Found', status: 404, code: 'not_found' }, { status: 404 });
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) {
    return Response.json(
      { title: 'Forbidden', status: 403, code: 'forbidden', detail: 'Cross-origin upload' },
      { status: 403 },
    );
  }
  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > MAX_BYTES)
    return Response.json(
      { title: 'Payload Too Large', status: 413, code: 'payload_too_large', detail: 'Max 26 MB' },
      { status: 413 },
    );
  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data'))
    return Response.json(
      { title: 'Unsupported Media Type', status: 415, code: 'unsupported_media_type' },
      { status: 415 },
    );
  const upstream = await adminUpstream(`/v1/admin/products/${productId}/media`, {
    method: 'POST',
    headers: { 'content-type': contentType },
    body: await req.arrayBuffer(),
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
