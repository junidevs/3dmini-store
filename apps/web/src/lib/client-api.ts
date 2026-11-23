'use client';

/** Browser calls go to the same-origin /api proxy (cookies included, CORS closed). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string | undefined,
    public readonly errors: { path: string; message: string }[] = [],
  ) {
    super(detail ?? `HTTP ${status}`);
  }
}

export async function api<T>(
  path: string,
  init: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.idempotencyKey) headers['idempotency-key'] = init.idempotencyKey;
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? null : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  if (!res.ok) {
    const p = (await res.json().catch(() => ({}))) as {
      detail?: string;
      title?: string;
      errors?: { path: string; message: string }[];
    };
    throw new ApiError(res.status, p.detail ?? p.title, p.errors);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export interface CartLine {
  variantId: string;
  productSlug: string;
  name: string;
  sku: string;
  scaleMm: number;
  finish: string;
  availability: string;
  productType: string;
  quantity: number;
  available: number | null;
  unitPriceMinor: number | null;
  lineTotalMinor: number;
  posterUrl: string | null;
}

export interface Cart {
  currency: 'PLN' | 'EUR' | 'USD';
  countryCode: string;
  couponCode: string | null;
  lines: CartLine[];
  freeShippingThresholdMinor: number | null;
  pricing: {
    subtotalMinor: number;
    discountMinor: number;
    couponApplied: string | null;
    shippingMinor: number;
    freeShipping: boolean;
    remainingToFreeShippingMinor: number | null;
    codFeeMinor: number;
    vatMinor: number;
    totalMinor: number;
  };
}
