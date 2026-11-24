import {
  type Currency,
  type ProductDetailDto,
  cartLineInputSchema,
  cartQuantitySchema,
  catalogQuerySchema,
  checkoutInputSchema,
  couponInputSchema,
  magicLinkRequestSchema,
  orderLookupSchema,
  priceCart,
  productListQuerySchema,
  stockAlertInputSchema,
  ticketInputSchema,
} from '@3dmini/contracts';
import { type HttpHandler, HttpResponse, delay, http } from 'msw';
import type { z } from 'zod';
import { type MockLocale, fixtures } from './fixtures.js';
import { problem } from './problem.js';

/**
 * MSW handlers mirroring the public /v1 API: same paths, strict query/body validation with the
 * Zod contracts, the real pricing engine (`priceCart`), problem+json errors with codes, cookies,
 * idempotent checkout and rate limits. State lives in memory per handler set.
 *
 * Scenarios (header `x-mock-scenario`, cookie `mock-scenario` or the `scenario` option) force
 * failure modes: slow | offline | server-error | rate-limited | maintenance | out-of-stock.
 */
export const MOCK_SCENARIOS = [
  'default',
  'slow',
  'offline',
  'server-error',
  'rate-limited',
  'maintenance',
  'out-of-stock',
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

/** Valid coupon in mock mode (percent off), mirroring an admin-created coupon row. */
export const MOCK_COUPON = { code: 'MOCK10', kind: 'percent' as const, value: 10 };

export interface MockOptions {
  /** Base the handlers listen on, e.g. `http://api:4000/v1` (server) or `/api` (browser). */
  baseUrl: string;
  /** Artificial latency per request in ms (default 0; dev mode uses ~150 for realism). */
  latencyMs?: number;
  /** Default scenario when the request does not pick one. */
  scenario?: MockScenario;
  /**
   * Without a cookie jar (component tests in node) every request shares one cart; in dev mode
   * each browser gets its own `cart` cookie like with the real api.
   */
  sharedCart?: boolean;
}

interface MockCart {
  lines: Map<string, number>;
  couponCode: string | null;
}
interface MockOrder {
  dto: typeof fixtures.orderSample;
  token: string;
}

const CART_COOKIE = 'cart';
/** Recorded order line: every simulated line copies its fields (events, flags, edition). */
const LINE_TEMPLATE = fixtures.orderSample.lines[0] ?? {
  id: '',
  name: '',
  sku: '',
  scaleMm: 32,
  finish: 'unpainted',
  quantity: 1,
  totalMinor: 0,
  status: 'awaiting_cod',
  editionNumber: null,
  events: [],
  canWithdraw: false,
  canClaim: false,
};

function variantIndex(locale: MockLocale) {
  const map = new Map<
    string,
    { product: ProductDetailDto; variant: ProductDetailDto['variants'][number] }
  >();
  for (const product of fixtures.productDetails[locale])
    for (const variant of product.variants) map.set(variant.id, { product, variant });
  return map;
}

function issues(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
}

function localeOf(url: URL): MockLocale {
  return url.searchParams.get('locale') === 'en' ? 'en' : 'pl';
}

export function createHandlers(options: MockOptions): HttpHandler[] {
  const base = options.baseUrl.replace(/\/$/, '');
  const carts = new Map<string, MockCart>();
  const orders = new Map<string, MockOrder>();
  const idempotent = new Map<string, unknown>();
  const buckets = new Map<string, number[]>();
  const variants = { pl: variantIndex('pl'), en: variantIndex('en') };
  const stock = new Map<string, number>();
  for (const { variant } of variants.pl.values()) stock.set(variant.id, variant.available);
  let orderSeq = 1;

  const currency = fixtures.checkoutOptions.currency as Currency;
  const threshold =
    (fixtures.settings['shipping.free_threshold'] as Record<string, number> | undefined)?.[
      currency
    ] ?? null;
  const codFee = fixtures.checkoutOptions.payment.codFeeMinor;
  const taxRegime = fixtures.settings['tax.regime'] === 'exempt' ? 'exempt' : 'vat_active';

  /** Same contract as the api: per-route bucket per minute, 429 with Retry-After. */
  function limited(bucket: string, perMinute: number): HttpResponse<string> | null {
    const now = Date.now();
    const hits = (buckets.get(bucket) ?? []).filter((t) => now - t < 60_000);
    hits.push(now);
    buckets.set(bucket, hits);
    return hits.length > perMinute
      ? problem(429, { retryAfter: Math.ceil(60 / perMinute), detail: 'Too many requests' })
      : null;
  }

  function cartFor(cookies: Record<string, string>): {
    id: string;
    cart: MockCart;
    isNew: boolean;
  } {
    const id = cookies[CART_COOKIE] ?? (options.sharedCart ? 'shared' : crypto.randomUUID());
    const existing = carts.get(id);
    if (existing) return { id, cart: existing, isNew: false };
    const cart: MockCart = { lines: new Map(), couponCode: null };
    carts.set(id, cart);
    return { id, cart, isNew: true };
  }

  function cartView(cart: MockCart, locale: MockLocale, shippingId?: string, cod = false) {
    const methods = fixtures.checkoutOptions.shipping;
    const method =
      methods.find((m) => m.id === shippingId) ??
      [...methods].sort((a, b) => a.priceMinor - b.priceMinor)[0];
    const rows = [...cart.lines.entries()].flatMap(([variantId, quantity]) => {
      const hit = variants[locale].get(variantId);
      return hit ? [{ ...hit, quantity }] : [];
    });
    const pricing = priceCart({
      currency,
      lines: rows.map((r) => ({
        variantId: r.variant.id,
        quantity: r.quantity,
        unitGrossMinor: r.variant.price?.current.amountMinor ?? 0,
        vatRateBp: 2300,
      })),
      coupon:
        cart.couponCode === MOCK_COUPON.code
          ? { ...MOCK_COUPON, currency: null, minSubtotalMinor: null }
          : null,
      shippingMinor: method?.priceMinor ?? 0,
      freeShippingThresholdMinor: threshold,
      codFeeMinor: cod ? codFee : 0,
      taxRegime,
    });
    const problems = rows
      .filter(
        (r) => r.product.availability === 'in_stock' && r.quantity > (stock.get(r.variant.id) ?? 0),
      )
      .map((r) => `Not enough stock for ${r.variant.sku}`);
    return {
      currency,
      countryCode: fixtures.checkoutOptions.countryCode,
      couponCode: cart.couponCode,
      freeShippingThresholdMinor: threshold,
      problems,
      pricing,
      lines: rows.map((r) => {
        const priced = pricing.lines.find((l) => l.variantId === r.variant.id);
        return {
          variantId: r.variant.id,
          productId: r.product.id,
          productSlug: r.product.slug,
          name: r.product.name,
          sku: r.variant.sku,
          scaleMm: r.variant.scaleMm,
          finish: r.variant.finish,
          availability: r.product.availability,
          productType: r.product.productType,
          quantity: r.quantity,
          available: r.product.availability === 'in_stock' ? (stock.get(r.variant.id) ?? 0) : null,
          unitPriceMinor: r.variant.price?.current.amountMinor ?? null,
          lineTotalMinor: priced?.totalMinor ?? 0,
          posterUrl: r.product.poster?.url ?? null,
        };
      }),
    };
  }

  function withCartCookie(body: unknown, id: string, isNew: boolean): HttpResponse<string> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    };
    if (isNew && !options.sharedCart)
      headers['set-cookie'] = `${CART_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax`;
    return new HttpResponse(JSON.stringify(body), { status: 200, headers });
  }

  /** Applies latency and the selected failure scenario before the real resolver runs. */
  type Resolver = Parameters<typeof http.get>[1];
  const wrap =
    (resolver: Resolver, kind: 'read' | 'cart' | 'checkout' = 'read'): Resolver =>
    async (info) => {
      const scenario = (info.request.headers.get('x-mock-scenario') ??
        info.cookies['mock-scenario'] ??
        options.scenario ??
        'default') as MockScenario;
      if (options.latencyMs) await delay(options.latencyMs);
      switch (scenario) {
        case 'slow':
          await delay(1500);
          break;
        case 'offline':
          return HttpResponse.error();
        case 'server-error':
          return problem(500, { detail: 'Unexpected error - it has been logged' });
        case 'rate-limited':
          return problem(429, { retryAfter: 30, detail: 'Too many requests' });
        case 'maintenance':
          if (kind !== 'read')
            return problem(422, { code: 'maintenance', detail: 'The shop is in maintenance mode' });
          break;
        case 'out-of-stock':
          if (kind !== 'read')
            return problem(409, { code: 'out_of_stock', detail: 'Out of stock' });
          break;
        case 'default':
          break;
      }
      return resolver(info);
    };

  const json = (body: unknown, status = 200) =>
    HttpResponse.json(body as never, { status, headers: { 'cache-control': 'no-store' } });

  return [
    http.get(
      `${base}/settings/public`,
      wrap(() => json(fixtures.settings)),
    ),
    http.get(
      `${base}/markets`,
      wrap(() => json(fixtures.markets)),
    ),

    http.get(
      `${base}/categories`,
      wrap(({ request }) => {
        const url = new URL(request.url);
        const q = catalogQuerySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!q.success) return problem(400, { code: 'validation', errors: issues(q.error) });
        return json(fixtures.categories[q.data.locale]);
      }),
    ),
    http.get(
      `${base}/categories/:slug`,
      wrap(({ request, params }) => {
        const locale = localeOf(new URL(request.url));
        const category = fixtures.categories[locale].find(
          (c) => c.slug === params.slug || c.key === params.slug,
        );
        return category
          ? json(category)
          : problem(404, {
              code: 'category_not_found',
              detail: `Category ${String(params.slug)} not found`,
            });
      }),
    ),

    http.get(
      `${base}/products`,
      wrap(({ request }) => {
        const url = new URL(request.url);
        const q = productListQuerySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!q.success) return problem(400, { code: 'validation', errors: issues(q.error) });
        const { locale, category, limit, offset, sort } = q.data;
        let items = fixtures.products[locale].filter(
          (p) => !category || p.categoryKey === category,
        );
        if (sort === 'newest') items = [...items].reverse();
        return json({
          items: items.slice(offset, offset + limit),
          total: items.length,
          limit,
          offset,
          currency,
        });
      }),
    ),
    http.get(
      `${base}/products/:slug`,
      wrap(({ request, params }) => {
        const locale = localeOf(new URL(request.url));
        const product = fixtures.productDetails[locale].find((p) => p.slug === params.slug);
        return product
          ? json(product)
          : problem(404, {
              code: 'product_not_found',
              detail: `Product ${String(params.slug)} not found`,
            });
      }),
    ),
    http.get(
      `${base}/products/:id/reviews`,
      wrap(({ params }) => {
        const list = fixtures.reviews[String(params.id)];
        return json(list ?? { summary: null, items: [], total: 0 });
      }),
    ),
    http.post(
      `${base}/products/:slug/view`,
      wrap(() => new HttpResponse(null, { status: 204 })),
    ),

    http.get(
      `${base}/pages/:key`,
      wrap(({ request, params }) => {
        const locale = localeOf(new URL(request.url));
        const page = fixtures.pages[locale].find((p) => p.key === params.key);
        return page
          ? json(page)
          : problem(404, {
              code: 'page_not_found',
              detail: `Page ${String(params.key)} not found`,
            });
      }),
    ),
    http.get(
      `${base}/search/index`,
      wrap(({ request }) => json(fixtures.searchIndex[localeOf(new URL(request.url))])),
    ),

    // --- cart -------------------------------------------------------------------------------
    http.get(
      `${base}/cart`,
      wrap(({ cookies }) => {
        const { id, cart, isNew } = cartFor(cookies);
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }),
    ),
    http.post(
      `${base}/cart/lines`,
      wrap(async ({ request, cookies }) => {
        const body = cartLineInputSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        const hit = variants.pl.get(body.data.variantId);
        if (!hit?.variant.price)
          return problem(404, {
            code: 'variant_unavailable',
            detail: 'Product variant is not available',
          });
        const { id, cart, isNew } = cartFor(cookies);
        const quantity = (cart.lines.get(body.data.variantId) ?? 0) + body.data.quantity;
        if (hit.product.availability === 'in_stock') {
          const available = stock.get(body.data.variantId) ?? 0;
          if (available === 0)
            return problem(409, { code: 'out_of_stock', detail: 'Out of stock' });
        }
        cart.lines.set(body.data.variantId, Math.min(quantity, 20));
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }, 'cart'),
    ),
    http.put(
      `${base}/cart/lines/:variantId`,
      wrap(async ({ request, params, cookies }) => {
        const body = cartQuantitySchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        const { id, cart, isNew } = cartFor(cookies);
        const variantId = String(params.variantId);
        if (body.data.quantity === 0) cart.lines.delete(variantId);
        else cart.lines.set(variantId, body.data.quantity);
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }, 'cart'),
    ),
    http.delete(
      `${base}/cart/lines/:variantId`,
      wrap(({ params, cookies }) => {
        const { id, cart, isNew } = cartFor(cookies);
        cart.lines.delete(String(params.variantId));
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }, 'cart'),
    ),
    http.post(
      `${base}/cart/coupon`,
      wrap(async ({ request, cookies }) => {
        const tooMany = limited('coupon', 10);
        if (tooMany) return tooMany;
        const body = couponInputSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        if (body.data.code !== MOCK_COUPON.code)
          return problem(422, {
            code: 'coupon_invalid',
            detail: 'This code is invalid or no longer active',
          });
        const { id, cart, isNew } = cartFor(cookies);
        cart.couponCode = body.data.code;
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }, 'cart'),
    ),
    http.delete(
      `${base}/cart/coupon`,
      wrap(({ cookies }) => {
        const { id, cart, isNew } = cartFor(cookies);
        cart.couponCode = null;
        return withCartCookie(cartView(cart, 'pl'), id, isNew);
      }, 'cart'),
    ),

    // --- checkout ---------------------------------------------------------------------------
    http.get(
      `${base}/checkout/options`,
      wrap(() => json(fixtures.checkoutOptions)),
    ),
    http.get(
      `${base}/checkout/summary`,
      wrap(({ request, cookies }) => {
        const url = new URL(request.url);
        const { cart } = cartFor(cookies);
        return json(
          cartView(
            cart,
            'pl',
            url.searchParams.get('shipping') ?? undefined,
            url.searchParams.get('cod') === '1',
          ),
        );
      }),
    ),
    http.post(
      `${base}/checkout`,
      wrap(async ({ request, cookies }) => {
        const tooMany = limited('checkout', 10);
        if (tooMany) return tooMany;
        const key = request.headers.get('idempotency-key');
        if (!key || !/^[A-Za-z0-9-]{16,64}$/.test(key))
          return problem(400, {
            code: 'validation',
            errors: [{ path: 'Idempotency-Key', message: 'Required header (UUID)' }],
          });
        if (idempotent.has(key)) return json(idempotent.get(key), 201);
        const body = checkoutInputSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        const { cart } = cartFor(cookies);
        const view = cartView(
          cart,
          'pl',
          body.data.shippingMethod,
          body.data.paymentMethod === 'cod',
        );
        if (view.lines.length === 0 || view.problems.length > 0)
          return problem(422, {
            code: 'cart_invalid',
            detail: 'Cart is empty or contains unavailable items',
            errors: view.problems.map((p) => ({ path: 'cart', message: p })),
          });
        for (const line of view.lines)
          if (line.available !== null) stock.set(line.variantId, line.available - line.quantity);
        const number = `3DM-MOCK-${String(orderSeq++).padStart(6, '0')}`;
        const token = crypto.randomUUID().replaceAll('-', '');
        const cod = body.data.paymentMethod === 'cod';
        const status = cod ? 'awaiting_cod' : 'pending_payment';
        const now = new Date().toISOString();
        const method = fixtures.checkoutOptions.shipping.find(
          (m) => m.id === body.data.shippingMethod,
        );
        const dto: typeof fixtures.orderSample = {
          ...fixtures.orderSample,
          id: crypto.randomUUID(),
          number,
          email: body.data.email,
          status,
          createdAt: now,
          totals: {
            subtotalMinor: view.pricing.subtotalMinor,
            discountMinor: view.pricing.discountMinor,
            shippingMinor: view.pricing.shippingMinor,
            codFeeMinor: view.pricing.codFeeMinor,
            vatMinor: view.pricing.vatMinor,
            totalMinor: view.pricing.totalMinor,
          },
          couponCode: cart.couponCode,
          shipping: {
            ...fixtures.orderSample.shipping,
            method: method?.label ?? fixtures.orderSample.shipping.method,
            address: { ...fixtures.orderSample.shipping.address, ...body.data.address },
          },
          paymentMethod: body.data.paymentMethod,
          payment: { status: 'pending', method: body.data.paymentMethod },
          lines: view.lines.map((l) => ({
            ...LINE_TEMPLATE,
            id: crypto.randomUUID(),
            name: l.name,
            sku: l.sku,
            scaleMm: l.scaleMm,
            finish: l.finish,
            quantity: l.quantity,
            totalMinor: l.lineTotalMinor,
            status,
            events: [{ to: status, at: now }],
          })),
          can: { pay: !cod, cancel: true, invoice: cod },
        };
        orders.set(number, { dto, token });
        cart.lines.clear();
        cart.couponCode = null;
        const result = {
          orderId: dto.id,
          number,
          lookupToken: token,
          payment: cod ? null : { id: crypto.randomUUID(), url: `/platnosc/mock?s=mock` },
        };
        idempotent.set(key, result);
        return json(result, 201);
      }, 'checkout'),
    ),

    // --- orders -----------------------------------------------------------------------------
    http.get(
      `${base}/orders/:number`,
      wrap(({ request, params }) => {
        const order = orders.get(String(params.number));
        const token = new URL(request.url).searchParams.get('t');
        // Same answer for "no such order" and "wrong token": no enumeration.
        return order && token === order.token
          ? json(order.dto)
          : problem(404, { code: 'order_not_found', detail: 'Order not found' });
      }),
    ),
    http.post(
      `${base}/orders/lookup`,
      wrap(async ({ request }) => {
        const body = orderLookupSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        const order = orders.get(body.data.number);
        return order && order.dto.email === body.data.email
          ? json(order.dto)
          : problem(404, { code: 'order_not_found', detail: 'Order not found' });
      }),
    ),
    http.post(
      `${base}/orders/:number/cancel`,
      wrap(({ params }) => {
        const order = orders.get(String(params.number));
        if (!order) return problem(404, { code: 'order_not_found', detail: 'Order not found' });
        if (!order.dto.can.cancel)
          return problem(409, {
            code: 'order_not_cancellable',
            detail: 'Order is already in production or packing - it can no longer be cancelled',
          });
        order.dto = {
          ...order.dto,
          status: 'cancelled',
          can: { pay: false, cancel: false, invoice: false },
        };
        return new HttpResponse(null, { status: 204 });
      }, 'checkout'),
    ),

    // --- account (guest by default) ---------------------------------------------------------
    http.get(
      `${base}/account`,
      wrap(() => json({ customer: null })),
    ),
    http.get(
      `${base}/account/reviews`,
      wrap(() => problem(401, { code: 'sign_in_required', detail: 'Sign in first' })),
    ),
    http.post(
      `${base}/account/reviews`,
      wrap(() => problem(401, { code: 'sign_in_required', detail: 'Sign in first' })),
    ),
    http.get(
      `${base}/account/wishlist/ids`,
      wrap(() => json({ signedIn: false, ids: [] })),
    ),
    http.post(
      `${base}/auth/magic-link`,
      wrap(async ({ request }) => {
        const tooMany = limited('magic-link', 5);
        if (tooMany) return tooMany;
        const body = magicLinkRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        return new HttpResponse(null, { status: 204 });
      }),
    ),
    http.post(
      `${base}/stock-alerts`,
      wrap(async ({ request }) => {
        const body = stockAlertInputSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        return json({ position: 1 }, 201);
      }),
    ),
    http.post(
      `${base}/support/tickets`,
      wrap(async ({ request }) => {
        const tooMany = limited('ticket', 5);
        if (tooMany) return tooMany;
        const body = ticketInputSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return problem(400, { code: 'validation', errors: issues(body.error) });
        return json({ number: `T-MOCK-${Date.now() % 100000}` }, 201);
      }),
    ),

    // Anything else under the API base: the real api answers 404 problem+json.
    http.all(
      `${base}/*`,
      wrap(({ request }) =>
        problem(404, { detail: 'No mock for this route', instance: new URL(request.url).pathname }),
      ),
    ),
  ];
}
