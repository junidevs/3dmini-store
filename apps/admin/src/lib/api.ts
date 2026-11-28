import 'server-only';
import { headers } from 'next/headers';
import { env } from '../env';

const API = env.API_INTERNAL_URL;

export interface ProblemBody {
  title?: string;
  code?: string;
  detail?: string;
  status?: number;
  errors?: { path: string; message: string }[];
}

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: ProblemBody,
  ) {
    super(problem.detail ?? problem.title ?? `Admin API ${status}`);
  }
}

/**
 * fetch() that never throws: a refused connection or timeout becomes a problem+json 502 / 504
 * response, so Server Actions report it as a normal failed result instead of crashing (HTTP 500).
 */
async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    const status = timedOut ? 504 : 502;
    return Response.json(
      {
        title: timedOut ? 'Gateway Timeout' : 'Bad Gateway',
        status,
        code: 'service_unavailable',
      },
      { status, headers: { 'content-type': 'application/problem+json' } },
    );
  }
}

/** Forwards only the Cloudflare Access JWT (ADR-0007); nothing else from the browser. */
async function forwardHeaders(): Promise<Record<string, string>> {
  const incoming = await headers();
  const forward: Record<string, string> = { accept: 'application/json' };
  const accessJwt = incoming.get('cf-access-jwt-assertion');
  if (accessJwt) forward['cf-access-jwt-assertion'] = accessJwt;
  return forward;
}

export async function adminGet<T>(path: string): Promise<T> {
  const res = await safeFetch(`${API}/v1/admin${path}`, {
    headers: await forwardHeaders(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as ProblemBody;
    throw new AdminApiError(res.status, problem);
  }
  return (await res.json()) as T;
}

export type SendResult<T> =
  | { ok: true; status: number; data: T | null }
  | { ok: false; status: number; problem: ProblemBody };

export async function adminSend<T = unknown>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<SendResult<T>> {
  const forward = await forwardHeaders();
  if (body !== undefined) forward['content-type'] = 'application/json';
  const res = await safeFetch(`${API}/v1/admin${path}`, {
    method,
    headers: forward,
    body: body === undefined ? null : JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({ title: res.statusText }))) as ProblemBody;
    return { ok: false, status: res.status, problem };
  }
  const text = await res.text();
  return { ok: true, status: res.status, data: text ? (JSON.parse(text) as T) : null };
}

/** CSV imports: text/csv body (the api gives that content type its own 2 MB limit). */
export async function adminSendText<T = unknown>(
  method: 'POST' | 'PUT',
  path: string,
  text: string,
): Promise<SendResult<T>> {
  const forward = await forwardHeaders();
  forward['content-type'] = 'text/csv; charset=utf-8';
  const res = await safeFetch(`${API}/v1/admin${path}`, {
    method,
    headers: forward,
    body: text,
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({ title: res.statusText }))) as ProblemBody;
    return { ok: false, status: res.status, problem };
  }
  const body = await res.text();
  return { ok: true, status: res.status, data: body ? (JSON.parse(body) as T) : null };
}

/** Raw upstream fetch for the media/upload proxy routes. */
export async function adminUpstream(path: string, init: RequestInit): Promise<Response> {
  const forward = await forwardHeaders();
  const merged = new Headers(init.headers);
  for (const [k, v] of Object.entries(forward)) if (!merged.has(k)) merged.set(k, v);
  return safeFetch(`${API}${path}`, {
    ...init,
    headers: merged,
    signal: AbortSignal.timeout(60_000),
  });
}

// ---------------------------------------------------------------------------- types
export interface StaffMe {
  id: string;
  email: string;
  role: string;
  authMode: 'dev' | 'cloudflare-access';
}

export interface Summary {
  products: number;
  categories: number;
  stock: { onHand: number; reserved: number };
  launchChecklist: {
    placeholderProducts: number;
    placeholderCategories: number;
    placeholderPublishedPages: number;
    ready: boolean;
  };
}

export interface AdminProductRow {
  id: string;
  key: string;
  name: string | null;
  status: 'draft' | 'active' | 'archived';
  productType: string;
  availability: string;
  isPlaceholder: boolean;
  categoryName: string | null;
  variants: number;
  onHand: number;
  reserved: number;
  minPricePln: number | null;
  posterUrl: string | null;
  hasModel: boolean;
}

export interface Translation {
  name: string;
  slug: string;
  description: string;
  /** Products only: collection / series name. */
  series?: string;
}

export interface AdminVariant {
  id: string;
  sku: string;
  scaleMm: number;
  finish: 'unpainted' | 'painted';
  taxClass: string;
  position: number;
  onHand: number;
  reserved: number;
  prices: Partial<
    Record<'PLN' | 'EUR' | 'USD', { amountMinor: number; compareAtMinor: number | null }>
  >;
}

export interface AdminMedia {
  id: string;
  kind: 'image' | 'poster' | 'glb' | 'turntable' | 'usdz';
  url: string;
  width: number;
  height: number;
  altPl: string;
  altEn: string;
  bytes: number | null;
  mime: string | null;
  isPlaceholder: boolean;
  /** 3D pipeline (ADR-0031): processing -> ready | failed. */
  status: 'processing' | 'ready' | 'failed';
  lowUrl: string | null;
  processing: {
    sourceTriangles: number;
    sourceBytes: number;
    high: { triangles: number; bytes: number; textureSize: number };
    low: { triangles: number; bytes: number; textureSize: number };
  } | null;
  processingError: string | null;
  position: number;
}

export interface AdminProduct {
  id: string;
  key: string;
  categoryId: string;
  productType: string;
  availability: string;
  status: 'draft' | 'active' | 'archived';
  partCount: number;
  assemblyRequired: boolean;
  editionSize: number | null;
  craftSpecs: {
    printer?: string;
    resin?: string;
    layerHeightMicrons?: number;
    postProcessing?: string[];
  };
  atmosphere: { preset: string | null; color: string | null; strength: number } | null;
  position: number;
  publishAt: string | null;
  unpublishAt: string | null;
  isPlaceholder: boolean;
  translations: Partial<Record<'pl' | 'en', Translation>>;
  variants: AdminVariant[];
  media: AdminMedia[];
}

export interface AdminCategoryRow {
  id: string;
  key: string;
  position: number;
  themeKey: string | null;
  isPlaceholder: boolean;
  namePl: string | null;
  products: number;
}

export interface AdminCategory {
  id: string;
  key: string;
  position: number;
  themeKey: string | null;
  theme: Record<string, string> | null;
  atmosphere: string | null;
  publishAt: string | null;
  unpublishAt: string | null;
  isPlaceholder: boolean;
  translations: Partial<Record<'pl' | 'en', Translation>>;
}

export interface AdminSetting {
  key: string;
  value: unknown;
  description: string;
  unit: string | null;
  ownerRole: string;
  public: boolean;
}

export interface AuditItem {
  id: number;
  at: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  diff: unknown;
  hash: string;
}

export interface TrendItem {
  productId: string;
  key: string;
  name: string;
  slug: string | null;
  status: string;
  views: number;
  viewsPrev: number;
  units: number;
  unitsPrev: number;
  revenueMinor: number;
  wishlist: number;
  alerts: number;
  score: number;
  scorePrev: number;
  changePct: number | null;
}

export interface LowResin {
  id: string;
  brand: string;
  name: string;
  stockMl: number;
  lowStockMl: number;
  supplier: string;
  buyUrl: string;
}
