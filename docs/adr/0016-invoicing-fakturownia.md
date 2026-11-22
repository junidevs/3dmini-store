# ADR-0016: Invoicing through Fakturownia

- Status: Accepted (API verified in slice S9)
- Date: 2026-11-23

## Decision
`InvoicingPort` with a `FakturowniaAdapter` (REST API, API token) that issues VAT invoices and
credit notes, or "zw" invoices when `tax_regime = exempt`. B2B invoices go to KSeF through
Fakturownia. A `FakeInvoicingAdapter` renders a local PDF for dev and tests. We never build a
KSeF client or hand-write FA XML. Invoice requests are jobs triggered by payment events and are
idempotent per order.
