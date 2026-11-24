import 'server-only';
import {
  MARKET_COOKIE,
  type CategoryDto,
  type PageDto,
  type ProductDetailDto,
  type ProductListItemDto,
  type ReviewList,
  categoryDtoSchema,
  pageDtoSchema,
  productDetailDtoSchema,
  productListItemDtoSchema,
  reviewListSchema,
} from '@3dmini/contracts';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export class ApiNotFound extends Error {}

/**
 * Server-side API client: forwards only the market signals (cookie + Cloudflare geo header);
 * prices always come from the API (zero-trust pricing). Responses are validated with the
 * shared Zod contracts.
 */
async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const forward: Record<string, string> = { accept: 'application/json' };
  const market = cookieStore.get(MARKET_COOKIE)?.value;
  if (market && /^[A-Z]{2}$/.test(market)) forward.cookie = `${MARKET_COOKIE}=${market}`;
  const geo = headerStore.get('cf-ipcountry');
  if (geo) forward['cf-ipcountry'] = geo;
  const res = await fetch(`${API}/v1${path}`, {
    headers: forward,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) throw new ApiNotFound(path);
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return schema.parse(await res.json());
}

const productList = z.object({
  items: z.array(productListItemDtoSchema),
  total: z.number(),
  currency: z.string(),
});

export const api = {
  categories: (locale: string): Promise<CategoryDto[]> =>
    get(`/categories?locale=${locale}`, z.array(categoryDtoSchema)),
  category: (locale: string, slug: string): Promise<CategoryDto> =>
    get(`/categories/${encodeURIComponent(slug)}?locale=${locale}`, categoryDtoSchema),
  products: (
    locale: string,
    opts: { category?: string; limit?: number; sort?: 'position' | 'newest' } = {},
  ): Promise<{ items: ProductListItemDto[]; total: number; currency: string }> => {
    const q = new URLSearchParams({ locale, limit: String(opts.limit ?? 24) });
    if (opts.category) q.set('category', opts.category);
    if (opts.sort) q.set('sort', opts.sort);
    return get(`/products?${q.toString()}`, productList);
  },
  product: (locale: string, slug: string): Promise<ProductDetailDto> =>
    get(`/products/${encodeURIComponent(slug)}?locale=${locale}`, productDetailDtoSchema),
  reviews: (productId: string, limit = 10): Promise<ReviewList> =>
    get(`/products/${productId}/reviews?limit=${String(limit)}`, reviewListSchema),
  page: (locale: string, key: string): Promise<PageDto> =>
    get(`/pages/${encodeURIComponent(key)}?locale=${locale}`, pageDtoSchema),
  publicSettings: (): Promise<Record<string, unknown>> =>
    get('/settings/public', z.record(z.string(), z.unknown())),
  markets: (): Promise<{ countryCode: string; currency: string }[]> =>
    get(
      '/markets',
      z.array(z.object({ countryCode: z.string(), currency: z.string(), enabled: z.boolean() })),
    ),
};
