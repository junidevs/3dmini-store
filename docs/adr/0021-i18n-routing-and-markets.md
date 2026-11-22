# ADR-0021: i18n routing and market selection

- Status: Accepted
- Date: 2026-11-23

## Decision
- next-intl 4.x, locales `pl` (default, no prefix) and `en` (`/en`), `localePrefix: 'as-needed'`,
  hreflang alternates. Localized slugs live in `*_translations` tables.
- Market (ADR-0002): `markets(country_code, currency, enabled)` table. The country is chosen in
  the header, default from `CF-IPCountry`, fallback `PL`, stored in the `market` cookie and on the
  cart. The server resolves market -> currency -> price list on every request and never trusts
  a client-sent price or currency.
- The static shell (layout, copy, media) is cacheable; the price / stock / ETA island is dynamic
  and varies by market.
