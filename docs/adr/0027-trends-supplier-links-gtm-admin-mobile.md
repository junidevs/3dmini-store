# ADR-0027: Trends, supplier links, GTM and mobile admin

- Status: accepted
- Date: 2026-11-23
- Context: owner review of the admin after ADR-0026

## Context

The owner asked for: printer/resin fields in the product form chosen from the admin catalog,
photos and the 3D model at product creation, a usable admin on phones, Google Tag Manager,
a "what is trending" view in the admin and direct reorder links for resins.

## Decisions

1. **Craft specs stay denormalised strings** (`craftSpecs.printer` = printer model,
   `craftSpecs.resin` = brand + name) selected from the catalog. The product page shows a public
   label, and renaming a catalog entry must not rewrite published products; a stored value
   missing from the catalog stays selectable ("spoza katalogu").
2. **One-step product creation**: the Server Action checks inputs first, then creates the
   product, the optional first variant (PLN price, opening stock with reason `received`) and
   uploads files through the same multipart api endpoint as the media tab (the api validates
   and re-encodes). Partial failures do not roll the product back; the product page lists them.
   Admin `serverActions.bodySizeLimit` raised to 80 MB (GLB up to 25 MB + photos).
3. **Supplier links** (`resins.buy_url`, `resins.supplier`, `printers.url`,
   `packaging_items.buy_url`, migration 0005): https only (`supplierLinkSchema`), opened with
   `rel="noreferrer noopener"`; the low-resin task carries the link.
4. **Trends from first-party data**: `product_views_daily` (catalog module) counts anonymous
   product page views - no cookies, storage or identifiers, so no consent is needed; bots by
   user agent are skipped and a per-IP rate limit (30/min) caps inflation. The admin ranks
   products by views + 10 x paid units + 3 x (wishlist + stock alerts) against the previous
   period. GA4 Data API in the admin was not added: it needs a service account and duplicates
   GA4's own reports.
5. **Google Tag Manager** (`GTM_CONTAINER_ID`) after the analytics consent with Consent Mode v2
   defaults denied; only `analytics_storage` is granted (no marketing consent category yet, so
   Ads remarketing stays off). With GTM set, direct GA4 is not loaded (no double counting);
   events go to `dataLayer`. Search Console / Bing verification meta from env.
6. **Mobile admin**: top bar + slide-in drawer (closes on X, backdrop, Escape, navigation;
   `invisible` when closed so it leaves the tab order); cards/stats tighter on phones.

## Consequences

- Marketing cookies (Google Ads, Meta pixel) need a third consent category and lawyer-approved
  banner text before they can be switched on.
- View counts start at deployment; there is no history before it.
