import type { MetadataRoute } from 'next';
import { env } from '../env';

const SITE = env.APP_URL;

/** Demo stays out of search engines; production sets SITE_INDEXABLE=true at launch. */
export default function robots(): MetadataRoute.Robots {
  if (env.SITE_INDEXABLE !== 'true') return { rules: [{ userAgent: '*', disallow: '/' }] };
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
