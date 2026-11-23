import 'server-only';
import { headers } from 'next/headers';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/**
 * Admin API client. Forwards the Cloudflare Access JWT so the api's AdminGuard can verify the
 * staff identity (ADR-0007); nothing else from the browser is forwarded.
 */
export async function adminGet<T>(path: string): Promise<T> {
  const incoming = await headers();
  const forward: Record<string, string> = { accept: 'application/json' };
  const accessJwt = incoming.get('cf-access-jwt-assertion');
  if (accessJwt) forward['cf-access-jwt-assertion'] = accessJwt;
  const res = await fetch(`${API}/v1/admin${path}`, {
    headers: forward,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Admin API ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export interface StaffMe {
  email: string;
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

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  productType: string;
  availability: string;
  isPlaceholder: boolean;
  variants: number;
  onHand: number;
  reserved: number;
  minPricePln: number | null;
}

export interface AdminSetting {
  key: string;
  value: unknown;
  description: string;
  unit: string | null;
  ownerRole: string;
  public: boolean;
}
