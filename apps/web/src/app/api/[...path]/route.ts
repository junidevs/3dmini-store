import type { NextRequest } from 'next/server';
import { env } from '../../../env';

/**
 * Same-origin proxy /api/* -> api /v1/* on the private network (MASTER_PROMPT <architecture>).
 * Implemented as a route handler (not next.config rewrites) so the target is read at runtime.
 * Admin routes are never reachable through the storefront hostname.
 */
const API = env.API_INTERNAL_URL;
const MAX_BODY_BYTES = 64 * 1024;
/** Claim photos are the only public upload (re-encoded by the api, max 10 MB each). */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const isUpload = (path: string[]) =>
  path[0] === 'orders' && path[2] === 'claims' && path[4] === 'photos';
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
  'content-disposition',
];

/** Errors raised by the proxy itself use the api's problem+json shape (code included). */
function problem(status: number, title: string, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title, status, code }), {
    status,
    headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' },
  });
}

async function handle(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  if (path[0] === 'admin' || path.some((p) => p === '..' || p.includes('\\'))) {
    return problem(404, 'Not Found', 'not_found');
  }
  const limit = isUpload(path) ? MAX_UPLOAD_BYTES : MAX_BODY_BYTES;
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > limit) return problem(413, 'Payload Too Large', 'payload_too_large');

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);

  const body =
    request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > limit)
    return problem(413, 'Payload Too Large', 'payload_too_large');

  const target = `${API}/v1/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    return timedOut
      ? problem(504, 'Gateway Timeout', 'service_unavailable')
      : problem(502, 'Bad Gateway', 'service_unavailable');
  }
  const out = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    if (name === 'set-cookie') continue;
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  // Several cookies (cart + sid) must stay separate headers.
  for (const cookie of upstream.headers.getSetCookie()) out.append('set-cookie', cookie);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
