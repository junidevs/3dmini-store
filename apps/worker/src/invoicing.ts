import type { WorkerEnv } from './env.js';

/**
 * InvoicingPort (ADR-0016). FakeInvoicingAdapter numbers invoices locally (FV/YYYY/MM/NNNN).
 * FakturowniaAdapter issues the document through the Fakturownia REST API
 * (POST https://<domain>.fakturownia.pl/invoices.json); B2B invoices reach KSeF through the
 * account's KSeF integration in Fakturownia - we never build FA XML or the KSeF auth flow.
 * Verify the field set against a test account before enabling it in production (ADR-0026).
 */
export interface InvoiceRequest {
  orderNumber: string;
  issueDate: string;
  currency: string;
  locale: 'pl' | 'en';
  buyer: {
    name: string;
    email: string;
    street: string;
    postCode: string;
    city: string;
    country: string;
    company?: string | undefined;
    nip?: string | undefined;
  };
  positions: { name: string; quantity: number; totalGrossMinor: number; vatRateBp: number }[];
  exempt: boolean;
}

export interface InvoicingPort {
  readonly provider: 'fake' | 'fakturownia';
  /** Returns the provider's invoice number, or null to let the fake numbering run. */
  issue(req: InvoiceRequest): Promise<{ number: string; externalId: string } | null>;
}

export class FakeInvoicingAdapter implements InvoicingPort {
  readonly provider = 'fake' as const;
  issue(): Promise<null> {
    return Promise.resolve(null);
  }
}

export class FakturowniaAdapter implements InvoicingPort {
  readonly provider = 'fakturownia' as const;
  constructor(
    private readonly domain: string,
    private readonly token: string,
  ) {}

  async issue(req: InvoiceRequest): Promise<{ number: string; externalId: string }> {
    const tax = (bp: number) => (req.exempt ? 'zw' : String(bp / 100));
    const body = {
      api_token: this.token,
      invoice: {
        kind: 'vat',
        issue_date: req.issueDate,
        sell_date: req.issueDate,
        payment_to: req.issueDate,
        status: 'paid',
        currency: req.currency,
        lang: req.locale,
        description: `Zamówienie ${req.orderNumber}`,
        buyer_name: req.buyer.company ?? req.buyer.name,
        buyer_tax_no: req.buyer.nip ?? '',
        buyer_email: req.buyer.email,
        buyer_street: req.buyer.street,
        buyer_post_code: req.buyer.postCode,
        buyer_city: req.buyer.city,
        buyer_country: req.buyer.country,
        positions: req.positions.map((p) => ({
          name: p.name,
          quantity: p.quantity,
          total_price_gross: (p.totalGrossMinor / 100).toFixed(2),
          tax: tax(p.vatRateBp),
        })),
      },
    };
    const res = await fetch(`https://${this.domain}.fakturownia.pl/invoices.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Fakturownia responded ${res.status}`);
    const json = (await res.json()) as { id?: number; number?: string };
    if (!json.number || json.id === undefined) throw new Error('Fakturownia: no invoice number');
    return { number: json.number, externalId: String(json.id) };
  }
}

export function invoicingFor(env: WorkerEnv): InvoicingPort {
  return env.FAKTUROWNIA_DOMAIN && env.FAKTUROWNIA_API_TOKEN
    ? new FakturowniaAdapter(env.FAKTUROWNIA_DOMAIN, env.FAKTUROWNIA_API_TOKEN)
    : new FakeInvoicingAdapter();
}
