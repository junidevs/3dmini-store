import { api } from '../../../lib/api';
import { env } from '../../../env';

export const dynamic = 'force-dynamic';

const SITE = env.APP_URL;

const esc = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] ?? c,
  );

/**
 * Google Merchant Center product feed (free listings, MASTER_PROMPT <seo_and_analytics>):
 * RSS 2.0 with the g: namespace, Polish storefront, PLN prices computed by the API.
 * Placeholder (demo) products are never listed.
 */
export async function GET(): Promise<Response> {
  const setting = (await api.publicSettings())['brand.name'];
  const brand = typeof setting === 'string' ? setting : '3dmini-store';
  const list = await api.products('pl', { limit: 100 });
  const items = list.items
    .filter((p) => !p.isPlaceholder && p.priceFrom)
    .map((p) => {
      const price = p.priceFrom?.current;
      const availability = p.availability === 'preorder' ? 'preorder' : 'in_stock';
      return `<item>
<g:id>${esc(p.id)}</g:id>
<title>${esc(p.name)}</title>
<link>${esc(`${SITE}/produkt/${encodeURIComponent(p.slug)}`)}</link>
${p.poster ? `<g:image_link>${esc(`${SITE}${p.poster.url}`)}</g:image_link>` : ''}
<g:price>${((price?.amountMinor ?? 0) / 100).toFixed(2)} ${esc(price?.currency ?? 'PLN')}</g:price>
<g:availability>${availability}</g:availability>
<g:condition>new</g:condition>
<g:brand>${esc(brand)}</g:brand>
<g:identifier_exists>no</g:identifier_exists>
<g:age_group>adult</g:age_group>
</item>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${esc(brand)}</title>
<link>${esc(SITE)}</link>
<description>${esc(brand)}</description>
${items}
</channel>
</rss>`;
  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
