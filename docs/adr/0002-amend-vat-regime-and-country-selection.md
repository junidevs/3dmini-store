# ADR-0002: Amend ADR-0001 - VAT regime at launch and country/currency selection

- Status: Accepted
- Date: 2026-11-23
- Deciders: owner, AI agent (lead engineer)
- Amends: [ADR-0001](0001-phase-0-discovery-decisions.md) decisions 4 and 10

## Context

After approving Phase 0 the owner changed one answer and clarified another:

- Decision 4 (VAT regime): "for now apply prices with VAT".
- Decision 10 (currency): the visitor sees prices before giving an address, so the country
  cannot come only from the checkout address.

## Decision

1. **VAT regime at launch is `vat_active`.** Prices are entered and shown gross, including
   Polish VAT (rate per product tax class from the versioned rate table, standard 23%).
   Invoices through Fakturownia carry VAT. The art. 113 exemption stays implemented as the
   other value of the `tax_regime` platform setting, and switching needs no code change.
   Threshold monitoring (art. 113 limit, EU 10,000 EUR distance-sales threshold) stays, because
   it decides when OSS registration becomes necessary once other EU countries are enabled.
   `VAT_STATUS` in `<project_inputs>` stays `[XXXXX]` until the owner states the actual
   registration.
2. **Country selector in the header drives the currency.**
   - The storefront header has a country selector. The currency is derived from the country
     (PL -> PLN, other EU -> EUR, US -> USD in P1); there is no separate currency switcher.
   - The first visit defaults to the geo-IP country from Cloudflare (`CF-IPCountry`); if that
     country is not enabled, the default is PL.
   - The choice is stored in a first-party cookie (`market`, not a secret) and on the cart.
     The server resolves it on every request; prices are never taken from the client.
   - Checkout only confirms the country. If the customer enters a delivery address in another
     enabled country, the cart is re-priced in that country's currency and the change is
     shown before payment.
   - At launch only Poland / PLN is enabled, so the selector renders as a static label until a
     second country is enabled.

## Consequences

- Pricing engine: one code path. `exempt` = VAT rate 0 with the "zw" legal basis on invoices;
  `vat_active` = gross price includes VAT, net and VAT are derived (rounding in the pricing ADR).
- Omnibus price history is per currency, so a market switch never mixes histories.
- Accountant questions in `docs/PLAN.md` are updated: VAT-active registration date, JPK_V7,
  and when OSS is needed.
- Static-shell caching: the price island varies by the `market` cookie; the static shell does
  not contain prices.
