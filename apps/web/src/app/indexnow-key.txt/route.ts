import { env } from '../../env';
/** IndexNow key file (keyLocation sent by the worker on publish). 404 when not configured. */
export function GET(): Response {
  const key = env.INDEXNOW_KEY;
  if (!key) return new Response('Not found', { status: 404 });
  return new Response(key, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
