import { formatMoney } from '@3dmini/contracts';
import type { Currency } from '@3dmini/contracts';

const esc = (s: string | number | null | undefined) =>
  String(s ?? '').replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

export interface InvoiceData {
  number: string;
  issuedAt: Date;
  orderNumber: string;
  currency: Currency;
  taxRegime: string;
  seller: { name: string; nip: string; address: string };
  buyer: { name: string; address: string; company?: string | undefined; nip?: string | undefined };
  lines: {
    name: string;
    quantity: number;
    totalMinor: number;
    vatRateBp: number;
    vatMinor: number;
  }[];
  shippingMinor: number;
  codFeeMinor: number;
  totalMinor: number;
  vatMinor: number;
}

/**
 * Printable invoice document rendered by the FakeInvoicingAdapter (ADR-0016). In production
 * Fakturownia issues the legal invoice (and sends B2B ones to KSeF); this document is the local
 * stand-in so the whole flow is testable without an account.
 */
export function renderInvoiceHtml(d: InvoiceData): string {
  const fmt = (m: number) => formatMoney({ amountMinor: m, currency: d.currency }, 'pl-PL');
  const exempt = d.taxRegime === 'exempt';
  const rows = d.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.name)}</td><td class="n">${l.quantity}</td><td class="n">${fmt(l.totalMinor - l.vatMinor)}</td><td class="n">${exempt ? 'zw' : `${l.vatRateBp / 100}%`}</td><td class="n">${fmt(l.vatMinor)}</td><td class="n">${fmt(l.totalMinor)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Faktura ${esc(d.number)}</title>
<style>body{font-family:system-ui,sans-serif;color:#111;max-width:820px;margin:40px auto;padding:0 24px;font-size:14px}
h1{font-size:22px;font-weight:600;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:24px}
td,th{border-bottom:1px solid #e5e5e5;padding:8px 6px;text-align:left}th{font-weight:500;color:#555;font-size:12px}
.n{text-align:right;font-variant-numeric:tabular-nums}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:24px}
.muted{color:#666;font-size:12px}.total{font-size:18px;font-weight:600;text-align:right;margin-top:16px}
.draft{border:1px dashed #a9360a;color:#a9360a;padding:8px 12px;margin-top:24px;font-size:12px}</style></head><body>
<h1>Faktura ${esc(d.number)}</h1><p class="muted">Data wystawienia: ${d.issuedAt.toISOString().slice(0, 10)} · Zamówienie ${esc(d.orderNumber)}</p>
<div class="grid"><div><p class="muted">Sprzedawca</p><p>${esc(d.seller.name)}<br>NIP: ${esc(d.seller.nip)}<br>${esc(d.seller.address)}</p></div>
<div><p class="muted">Nabywca</p><p>${esc(d.buyer.company ?? d.buyer.name)}${d.buyer.nip ? `<br>NIP: ${esc(d.buyer.nip)}` : ''}<br>${esc(d.buyer.address)}</p></div></div>
<table><thead><tr><th>Pozycja</th><th class="n">Ilość</th><th class="n">Netto</th><th class="n">VAT</th><th class="n">Kwota VAT</th><th class="n">Brutto</th></tr></thead><tbody>${rows}
${d.shippingMinor + d.codFeeMinor > 0 ? `<tr><td>Wysyłka${d.codFeeMinor ? ' i opłata za pobranie' : ''}</td><td class="n">1</td><td class="n"></td><td class="n"></td><td class="n"></td><td class="n">${fmt(d.shippingMinor + d.codFeeMinor)}</td></tr>` : ''}
</tbody></table><p class="total">Razem: ${fmt(d.totalMinor)}</p><p class="n muted">w tym VAT: ${fmt(d.vatMinor)}</p>
${exempt ? '<p class="muted">Zwolnienie z VAT na podstawie art. 113 ust. 1 ustawy o VAT.</p>' : ''}
<p class="draft">Dokument wygenerowany lokalnie przez adapter testowy - w produkcji fakturę wystawia Fakturownia (KSeF dla B2B).</p>
</body></html>`;
}
