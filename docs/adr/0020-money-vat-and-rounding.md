# ADR-0020: Money, VAT engine and rounding

- Status: Accepted (Money type in Phase 2, engine in slice S3)
- Date: 2026-11-23

## Decision
- `Money = { amountMinor: integer, currency: 'PLN' | 'EUR' | 'USD' }`, stored as `bigint` minor
  units. No floats anywhere; all arithmetic in integer minor units with explicit rounding.
- EU prices are entered **gross** per currency (B2C). The engine derives VAT and net per line:
  `vat = roundHalfEven(gross * rate_bp / (10000 + rate_bp))`, `net = gross - vat`. Rates come
  from the versioned `vat_rates(country, tax_class, rate_bp, valid_from)` table. VAT is computed
  per line and then summed (matches Fakturownia's gross-based invoices).
- `tax_regime = exempt` (ADR-0002): rate 0 with legal basis "art. 113 ust. 1" on invoices.
- US (P1): prices net; sales tax and duty estimate added at checkout (DDP).
- Discounts are allocated to lines with the largest-remainder method, so the line sum always
  equals the order total.
- Omnibus: every price change inserts `price_history(variant_id, currency, amount_minor,
  valid_from)`; the lowest price of the previous 30 days is computed from it.

## Verification
fast-check properties for every currency: sum of lines == total, net + vat == gross, no negative
amounts. Stryker >= 80% on pricing.
