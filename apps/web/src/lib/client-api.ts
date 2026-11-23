'use client';

/** Browser calls go to the same-origin /api proxy (cookies included, CORS closed). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string | undefined,
    public readonly errors: { path: string; message: string }[] = [],
    /** Stable problem code (packages/contracts PROBLEM_CODES); translated in the UI. */
    public readonly code?: string,
    public readonly retryAfter?: number,
  ) {
    super(detail ?? `HTTP ${status}`);
    this.name = 'ApiError';
  }
}

/** The request never reached the API (offline, DNS, aborted). */
export class NetworkError extends Error {
  constructor() {
    super('Network error');
    this.name = 'NetworkError';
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
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? null : JSON.stringify(init.body),
      credentials: 'same-origin',
    });
  } catch {
    throw new NetworkError();
  }
  if (!res.ok) {
    const p = (await res.json().catch(() => ({}))) as {
      detail?: string;
      title?: string;
      code?: string;
      retryAfter?: number;
      errors?: { path: string; message: string }[];
    };
    const retryHeader = Number(res.headers.get('retry-after'));
    throw new ApiError(
      res.status,
      p.detail ?? p.title,
      p.errors,
      p.code,
      p.retryAfter ?? (Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined),
    );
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
