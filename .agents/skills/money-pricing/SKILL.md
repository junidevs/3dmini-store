---
name: money-pricing
description: 'Money, VAT, discounts and Omnibus price rules. Use when code calculates, stores, parses or displays a price, total, tax or discount.'
---

# money-pricing

- Money is `{ amountMinor: integer, currency }` (`packages/contracts/src/money.ts`). Never floats.
- Totals are computed only on the server: `priceCart()` in `packages/contracts/src/commerce/pricing.ts`.
  The browser sends ids and quantities, never prices (Semgrep `no-client-price-fields`).
- VAT: gross prices, VAT split per line with `vatRateBp`; regime from setting `tax.regime`.
- Omnibus: every price change writes `price_history`; reductions show the lowest 30-day price.
- Parse admin money input with `parseMoneyInput()`; CSV amounts with `parseAmountMinor()`.
- Tests: `packages/contracts/src/money.test.ts`, `packages/contracts/src/commerce/commerce.test.ts` (add cases for every
  rounding change).
