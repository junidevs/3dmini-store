# ADR-0001: Phase 0 discovery decisions

- Status: Accepted; decisions 4 and 10 amended by [ADR-0002](0002-amend-vat-regime-and-country-selection.md), decision 7 superseded by [ADR-0032](0032-open-source-release.md)
- Date: 2026-11-22
- Deciders: owner, AI agent (lead engineer)

## Context

Phase 0 of the project brief (private, not in this repository) requires at most 10 questions to the owner, each with a
recommended default, limited to decisions that are ambiguous and expensive to reverse.
The owner answered all ten on 2026-11-22. This ADR records the answers so later sessions and
Phase 1 ADRs can rely on them. Values the owner has not provided stay `[TBD]` / `[XXXXX]`.

## Decision

1. **Brand.** Working codename `3dmini` is used in code, package names, repository and
   Terraform resources. The customer-facing brand name is a database setting edited in admin,
   so renaming needs no deploy. BRAND_NAME stays `[TBD]`.
   *Rationale:* unblocks Phases 1-2 without inventing a brand.
2. **Domain layout.** Storefront on the apex domain (`<apex>`, `www.<apex>` redirects to apex);
   admin on `admin.<apex>` behind Cloudflare Access. The domain itself is `[TBD]`.
   *Rationale:* one domain and one free Cloudflare zone (lowest cost), one Tunnel and one
   Apple Pay verification (simplest operations), routing by hostname inside one zone (scales to
   more nodes without DNS changes), all link equity on one short brand domain (best SEO).
3. **BUDGET_CAP.** [XXXXX] PLN per month. Alerts at 50 / 80 / 100%.
   *Rationale:* covers a fixed-price EU VPS, domain, second backup copy and GitHub Team with
   headroom; everything else runs on free tiers.
4. **VAT regime.** The seller is VAT-exempt under art. 113 of the Polish VAT Act at launch.
   The tax engine is built for both regimes behind a platform setting
   (`tax_regime = exempt | vat_active_oss`); switching needs no code change.
   *Rationale:* matches the owner's current status without blocking a later move to active VAT
   and OSS.
5. **EU markets at launch.** Poland only. Each further EU country is enabled by an admin flag,
   and the flag can be turned on only when a valid EPR packaging registration for that country
   is stored in the EPR registry. The code supports the whole EU shipping zone from day one.
   *Rationale:* EPR registrations (PPWR; e.g. LUCID in Germany) are per destination country and
   must exist before the first sale there.
6. **Invoicing SaaS.** Fakturownia, behind the InvoicingPort.
   *Rationale:* mature public REST API, KSeF support, foreign-currency invoices and "zw"
   (exempt) invoices. Details are refined in the Phase 1 invoicing ADR.
7. **GitHub.** Private repository in a GitHub organization on the Team plan.
   *Rationale:* branch protection and rulesets on private repositories need a paid plan; an
   organization makes adding a second developer simple.
8. **Design references.** The owner delivered 7 PNG references (third-party work, not part of
   this repository) during Phase 0 (2026-11-22). Phase 1 writes `docs/design/DESIGN.md` from them. The
   references are third-party sites and templates, used for inspiration only: no logos,
   brand assets or proprietary fonts are copied, and the nearest OFL equivalents are chosen
   instead. First reading (Phase 1 refines it):
   - Storefront, light editorial direction:
     - near-white or warm-grey backgrounds;
     - product photography on a matching tone, so the product is the hero;
     - large display type;
     - black pill CTAs;
     - small caps labels.
     Sources: ElevenLabs, hardgraft, Styleco, Ecstasy.
   - Storefront, dark "drop" direction:
     - dark navy surfaces with one saturated accent;
     - pill filter chips;
     - pre-order badges and an offer countdown;
     - colored category tiles and dark promo cards.
     Sources: the Gamehaven app and the Gearnix template. This direction fits limited drops and
     dark category themes.
   - Admin: a clean light SaaS dashboard with sidebar navigation, card charts and data tables
     (Drewl dashboard).
9. **Locale URLs.** Polish (default) without a prefix, English under `/en/...`, German later
   under `/de/...`; localized slugs and hreflang.
   *Rationale:* shortest URLs for the primary market, one domain; changing URL structure after
   launch would break SEO and links.
10. **Currency selection.** Currency follows the shipping country: PL -> PLN, other EU
    countries -> EUR, US -> USD (P1). The country selector drives the currency; there is no
    separate currency switcher.
    *Rationale:* fewest edge cases across VAT, Omnibus price history, refunds and payment
    methods (BLIK is PLN-only).

## Consequences

- The tax engine needs a regime setting and threshold monitoring:
  - it tracks year-to-date sales against the art. 113 limit and the EU-wide 10,000 EUR
    distance-sales threshold;
  - it raises admin alerts before either is reached.
  Open tax questions go to the accountant.
- Invoices for exempt sales are issued as "zw" invoices through Fakturownia. B2B reverse charge
  for intra-EU sales stays behind the VIES check and depends on the seller's VAT-UE status. The
  accountant must confirm this.
- Two parts must respect the EPR gating of countries:
  - the shipping-zone configuration;
  - the checkout country list.
- The GitHub Team cost (per seat) is counted inside BUDGET_CAP and shown in the cost dashboard.
- Passkeys use two WebAuthn RP IDs: the RP ID is `<apex>` for customers and `admin.<apex>` for
  admin. The admin uses `__Host-` cookies, which are scoped to its own host.
- next-intl runs with `localePrefix: 'as-needed'`.
- Currency is derived from the shipping country. The country is resolved server-side and
  stored on the cart; the price list for the cart's currency is used everywhere.
- Phase 1 ADRs (VAT engine, invoicing SaaS, i18n/routing, domains/DNS, cost guardrails)
  reference and refine this ADR.
