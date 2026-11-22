import { type NextRequest, NextResponse } from 'next/server';

/**
 * Same-origin proxy /api/* -> api /v1/* on the private network (MASTER_PROMPT <architecture>).
 * Implemented as a route handler (not next.config rewrites) so the target is read at runtime.
 * Admin routes are never reachable through the storefront hostname.
 */
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const MAX_BODY_BYTES = 64 * 1024;
const FORWARD_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'cookie',
  'idempotency-key',
  'user-agent',
  'cf-ipcountry',
  'stripe-signature',
];
const FORWARD_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'set-cookie',
  'location',
  'retry-after',
];

async function handle(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  if (path[0] === 'admin' || path.some((p) => p === '..' || p.includes('\\'))) {
    return NextResponse.json({ title: 'Not Found', status: 404 }, { status: 404 });
  }
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BODY_BYTES)
    return NextResponse.json({ title: 'Payload Too Large', status: 413 }, { status: 413 });

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);

  const body =
    request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > MAX_BODY_BYTES)
    return NextResponse.json({ title: 'Payload Too Large', status: 413 }, { status: 413 });

  const target = `${API}/v1/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  const out = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
