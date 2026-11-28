import { formatMoney } from '@3dmini/contracts';

/** Admin formatting (Polish UI, Warsaw time). */
export function pln(minor: number | null | undefined, currency = 'PLN'): string {
  if (minor === null || minor === undefined) return '—';
  return formatMoney({ amountMinor: minor, currency: currency as 'PLN' | 'EUR' | 'USD' }, 'pl-PL');
}

export function dt(value: string | Date | null | undefined, withTime = true): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pl-PL', {
    dateStyle: 'short',
    ...(withTime ? { timeStyle: 'short' } : {}),
    timeZone: 'Europe/Warsaw',
  }).format(new Date(value));
}

export const LINE_STATUS_PL: Record<string, string> = {
  pending_payment: 'Czeka na płatność',
  awaiting_cod: 'Za pobraniem',
  paid: 'Opłacone',
  in_production: 'W druku',
  quality_check: 'Kontrola jakości',
  painting: 'Malowanie',
  packing: 'Pakowanie',
  ready_to_ship: 'Gotowe do wysyłki',
  shipped: 'Wysłane',
  delivered: 'Dostarczone',
  cancelled: 'Anulowane',
  return_requested: 'Zwrot zgłoszony',
  returned: 'Zwrócone',
  refunded: 'Zwrot środków',
  backordered: 'Oczekuje na produkcję',
};

export const ORDER_STATUS_PL: Record<string, string> = {
  ...LINE_STATUS_PL,
  in_progress: 'W realizacji',
  partially_shipped: 'Częściowo wysłane',
  completed: 'Zakończone',
  partially_refunded: 'Częściowy zwrot',
};

export const PAYMENT_PL: Record<string, string> = {
  card: 'Karta',
  blik: 'BLIK',
  p24: 'Przelewy24',
  cod: 'Pobranie',
};

/** Pill tone for an order/line status. */
export function statusTone(status: string): 'active' | 'draft' | 'warn' | 'danger' | 'demo' {
  if (['delivered', 'completed', 'shipped', 'paid'].includes(status)) return 'active';
  if (['cancelled', 'refunded', 'returned'].includes(status)) return 'draft';
  if (['pending_payment', 'backordered', 'return_requested'].includes(status)) return 'warn';
  if (status === 'failed' || status === 'rejected') return 'danger';
  return 'demo';
}

/** Request timestamp for server components (kept out of the render body: react-hooks/purity). */
export function requestTime(): number {
  return Date.now();
}

/** 1 425 554 -> "1,43 mln", 299 994 -> "300 tys." (3D optimisation report). */
export function formatTriangles(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace('.', ',')} mln`;
  if (n >= 1000) return `${String(Math.round(n / 1000))} tys.`;
  return String(n);
}

export function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Polish text for the worker's 3D rejection reasons (ADR-0031); unknown ones pass through. */
export function modelErrorPl(reason: string | null): string {
  if (!reason) return 'nieznany błąd';
  if (reason.includes('no triangle meshes'))
    return 'plik nie zawiera siatki trójkątów (np. sama chmura punktów)';
  if (reason.includes('not a readable glTF')) return 'plik nie jest poprawnym modelem glTF 2.0';
  if (reason.includes('source has')) return 'model ma ponad 8 mln trójkątów';
  if (reason.includes('triangle budget')) return 'nie da się uprościć modelu do budżetu';
  if (reason.includes('bytes, budget'))
    return 'po optymalizacji plik jest nadal za duży (tekstury)';
  if (reason.includes('missing in storage')) return 'brak pliku źródłowego w magazynie';
  return reason;
}
