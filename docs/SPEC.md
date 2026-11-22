# SPEC - 3D Miniatures Store
Tags: [P0] launch, [P1] first quarter after launch, [P2] later.

## Catalog & discovery
- [P0] Categories (e.g. eras/factions) with admin-defined theme colors, texture, hero, layout blocks
- [P0] Product types: single miniature, multi-part kit, bundle, base, spare part, limited numbered edition
- [P0] Variants: scale (28/32/54/75 mm), unpainted/painted, painting tier
- [P0] Instant search with suggestions, typo tolerance, PL/EN synonyms, recent searches, zero-result fallback
- [P0] Filters: scale, category/era, painted, price, availability, new, limited
- [P0] Recommendations: bought together, fits with (bases, same faction), recently viewed
- [P1] Collections curated in admin; [P2] personalized recommendations

## Product page
- [P0] 3D viewer in tiers (poster, 360 turntable, low LOD, high LOD), raw resin / painted presets
- [P0] Scale comparison with silhouette + mm ruler; AR (Quick Look, Scene Viewer, WebXR), true-size and display-size AR on iPhone
- [P0] iPhone-safe 3D: tiering without Network/Device Memory APIs, crash-reload guard, 30 fps Low Power Mode, DPR clamp
- [P0] Photo/video gallery; part count, assembly needed, material, dimensions (tabular numbers)
- [P0] Live stock, limited edition counter, pre-order window, delivery date range (ETA)
- [P0] Omnibus lowest 30-day price on reductions
- [P0] 'How it's made': printer, resin, layer height, post-processing (from admin data)
- [P0] GPSR safety block, 14+ collector label
- [P0] Painting on request option (lead time, notes, reference images)
- [P1] Reviews with photos + verified-buyer badge + verification notice; Q&A
- [P1] Painting guide / paint recipe per model

## Cart
- [P0] Slide-out mini cart, optimistic updates, quantity edit, remove, save for later
- [P0] Free-shipping progress bar per country; cross-sell (bases, spares)
- [P0] Reservation timer for limited drops; coupon code; persistent cart across devices (logged in)
- [P0] Shipping and duties estimate by country before checkout

## Checkout
- [P0] One page: contact -> delivery -> address -> payment -> review; guest by default, passkey sign-in optional
- [P0] Express Checkout buttons (Apple Pay, Google Pay, Link, PayPal) on product page, cart, checkout top
- [P0] Delivery: InPost Paczkomat map, DPD Pickup map, InPost courier, DPD courier, COD (PL); EU options (US in P1); every parcel insured by the shop at order value, no paid insurance upsell
- [P0] Delivery date per method; address autocomplete; postal-code validation; saved addresses and default locker
- [P0] Company invoice toggle with NIP lookup (GUS/VIES autofill)
- [P0] Payment: card, BLIK inline, Przelewy24, PayPal, Apple/Google Pay, COD; no BNPL
- [P0] Consents (terms, optional marketing unticked), order button with legal wording
- [P0] Inline errors, retry with another method, retry link email for abandoned payment
- [P0] Confirmation page: order number, ETA, next steps, one-click account creation with passkey
- [P1] Gift options: gift message, no-price packing slip; gift cards
- [P1] US checkout with DDP duties

## After purchase
- [P0] Order page like Corsair: per-line status, backorder notice with ship window, tracking per parcel, PDF invoice, contact info
- [P0] Production timeline (printed, QA, painting, packed); photo approval for painted commissions
- [P0] Emails: confirmation, payment received, in production, shipped (tracking), delivered, review request
- [P0] Guest order lookup by order number + email; self-cancel before production/packing
- [P0] Withdrawal function: 'Withdraw from contract here' -> minimal form -> 'Confirm withdrawal' -> acknowledgment email; in account, guest lookup and order emails; whole 14-day period; returns tab, return label
- [P0] Claims wizard per line with evidence rules (in-browser camera, one-time code), spare-part replacement
- [P0] Reorder in one click
- [P1] SMS notifications (off at launch)

## Customer account
- [P0] Passkeys, magic link, sessions/devices list with revoke, login alerts
- [P0] Orders, returns, claims, invoices, addresses, saved company (NIP) profiles
- [P0] Wishlist; back-in-stock and drop notifications; waitlist position for drops
- [P0] Notification and consent preferences; GDPR export/delete
- [P0] Support tickets history
- [P1] 'My army' collection of owned models with paint guides, assembly PDFs, spare parts shortcut
- [P1] Add-to-calendar for drops (.ics); early access for account holders
- [P1] Referral codes; loyalty points; [P2] loyalty tiers
- [P1] Community gallery of painted models (UGC with moderation)

## Marketing & growth
- [P0] Discount codes, automatic promotions, drop countdowns, waitlists
- [P0] Google Search Console, Bing Webmaster + IndexNow, Merchant Center feed, structured data, sitemaps, hreflang
- [P0] GA4 + Consent Mode v2, PostHog EU, UTM/click-ID capture on orders
- [P0] Promotional emails to consenting customers (no newsletter program yet)
- [P1] Meta CAPI, Google Ads enhanced conversions, abandoned cart and back-in-stock emails
- [P1] Allegro, Ceneo feeds; [P2] Etsy; A/B experiments

## Support
- [P0] Help center (searchable FAQ, policies, shipping, scales guide, care guide)
- [P0] Steam-style order help wizard with automatic resolutions before contact
- [P0] Contact form -> tickets in admin with SLA timers and canned replies
- [P1] AI agent on MCP tools with confirmed safe actions and human handoff rules

## Admin
- [P0] Products, variants, media, 3D assets (trigger pipeline), CSV import/export, bulk edit
- [P0] Categories + themes with live preview and contrast check; page builder with blocks, drafts, preview, schedule
- [P0] Flags and schedules: publish windows, drops, pre-orders, kill switches, maintenance mode
- [P0] /platform-settings: typed, validated, audited settings (drop limits per customer/IP, reservation time, COD limits and fee, free-shipping thresholds, cut-off time, lead times, holidays, claim rules)
- [P0] Launch checklist: remaining placeholders (lorem ipsum, placeholder images/3D, DRAFT legal pages)
- [P0] Stock edits with reason codes; reservations view; low-stock settings
- [P0] Printers, resins (stock, price/ml), post-processing, painting tiers; production profiles per model
- [P0] Print queue, failures, QA, painting queue; resin consumption and restock alerts
- [P0] Orders, labels, pick lists, packing slips, pack-out photo + weight capture, edition numbers
- [P0] Returns and claims review console with evidence and risk score
- [P0] Tickets, customers, notes; discounts
- [P0] Costs per model, margins, stock valuation, reconciliation, accountant pack
- [P0] Packaging catalog (material, weight, supplier DoC), packaging per shipment, EPR registrations per country, packaging reports (BDO, LUCID)
- [P0] RBAC, MFA, audit log viewer, cost dashboard
- [P1] Analytics dashboards, anomaly alerts

## Finance
- [P0] Unit cost per variant from manual inputs; margins per currency
- [P0] Stripe and COD reconciliation; invoices via SaaS with KSeF; credit notes
- [P0] Monthly accountant pack: PDF summary + CSV files, emailed on the 1st

## Platform
- [P0] PLN, EUR, USD price lists; pl + en; EU + US shipping zones
- [P0] Performance budgets, WCAG 2.2 AA, cookie consent, compliance pages
- [P0] Terraform, one environment, Cloudflare Tunnel, backups with weekly restore test, budget caps
- [P0] /docs (setup, accounts, ADRs, runbooks, admin guide), .env.example with source comments and [XXXXX] placeholders
- [P0] Conventional Commits (commitlint + lefthook), release-please: semver tags + CHANGELOG.md
- [P0] Demo seeds: lorem ipsum PL/EN, placeholder images and 3D, publish guard against placeholders in production
- [P1] de locale; [P2] dynamic pricing, demand forecasting, Meilisearch, Redis if needed