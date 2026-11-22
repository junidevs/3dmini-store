import { parsePlaceholderSize, placeholderSvg } from '@3dmini/ui';

/** Placeholder images for seeded content (is_placeholder = true). Bounded and cacheable. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ size: string; label: string }> },
): Promise<Response> {
  const { size, label } = await params;
  const dims = parsePlaceholderSize(size);
  if (!dims) return new Response('Not found', { status: 404 });
  const text = decodeURIComponent(label).replace(/\.svg$/, '');
  return new Response(placeholderSvg(dims.width, dims.height, text), {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=86400, immutable',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
