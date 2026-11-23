import type { MetadataRoute } from 'next';

const SITE = process.env.APP_URL ?? 'http://localhost:3000';

/** Demo stays out of search engines; production sets SITE_INDEXABLE=true at launch. */
export default function robots(): MetadataRoute.Robots {
  if (process.env.SITE_INDEXABLE !== 'true') return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/kasa',
          '/checkout',
          '/en/checkout',
          '/zamowienie',
          '/en/order',
          '/konto',
          '/en/account',
          '/platnosc',
          '/en/pay',
        ],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
