# Modules and table ownership

The API is a modular monolith (ADR-0003, ADR-0031): one NestJS module per bounded context,
PostgreSQL as the only store, and **one owning context per table**. A module may read any
table (read models), but it **writes only its own tables**; changes in another context go
through that context's write API or through an outbox event (ADR-0011).

## Nest modules (`apps/api/src`)

| Module | Folder | Exports | Imports |
| --- | --- | --- | --- |
| `CoreModule` (global) | `modules/core` | AuditService, StorageService, IdempotencyService, AdminGuard | - |
| `PlatformModule` | `modules/settings`, `modules/markets` | SettingsService, MarketsService | - |
| `IdentityModule` | `modules/identity` | AuthService, PasskeysService | - |
| `SupportModule` | `modules/support` | SupportService | - |
| `CatalogModule` | `modules/catalog`, `pages`, `search`, `storage` (media delivery) | CatalogRepository | Platform |
| `OrdersModule` | `modules/shop`, `modules/payments` | ShopService, PaymentsService | Platform, Identity, Support |
| `AccountModule` | `modules/account` | - | Platform, Identity, Orders |
| `ReviewsModule` | `modules/reviews` (+ admin moderation controller) | - | Catalog, Identity |
| `BackOfficeModule` | `modules/admin` | - | Platform, Orders |

A module only sees what the modules it imports export; Nest refuses to boot otherwise. The
dependency graph is acyclic; keep it that way (no `forwardRef`).

## Table owners

Defined in `scripts/check-boundaries.mjs` (`OWNERS`), summarised here:

| Context | Tables |
| --- | --- |
| catalog | categories, category_translations, category_themes, products, product_translations, variants, media_assets, product_media, product_views_daily |
| pricing | variant_prices, price_history, vat_rates |
| inventory | inventory_levels, stock_movements, stock_reservations |
| orders | carts, cart_lines, coupons, orders, order_lines, order_line_events |
| payments | payments, refunds, processed_webhook_events, payouts, payout_items |
| fulfilment | shipments, packaging_items, epr_registrations |
| production | printers, resins, print_jobs |
| identity | customers, magic_links, passkeys, webauthn_challenges, sessions, staff_users |
| account | wishlist_items, stock_alerts, customer_addresses |
| returns | withdrawals, claims |
| support | tickets, ticket_messages, canned_replies, admin_tasks |
| finance | variant_costs, invoices, credit_notes, cost_entries |
| reviews | product_reviews |
| pages | pages, page_versions |
| platform | markets, platform_settings, platform_setting_versions, feature_flags |
| notifications | notifications_log |
| system (shared) | audit_logs, outbox_events, inbox_events, idempotency_keys |

## Write APIs

Code shared by the API and the worker lives next to the schema in
`packages/db/src/modules/<context>.ts` and takes the caller's transaction, so the change commits
with the business change. First one: **inventory** (`inventory.reserve`, `commitReservations`,
`releaseOrderStock`, `releaseExpiredReservations`, `adjustOnHand`, `restock`, ...): every
decrement is a conditional `UPDATE` and nothing else writes the stock tables (ADR-0010).

## The ratchet

`pnpm check:boundaries` (CI, `verify:quick`) scans the API and worker for Drizzle
`insert/update/delete` calls and raw `INSERT/UPDATE/DELETE` SQL. A write from a file to a table
owned by another context fails the build, unless the pair is listed in
`docs/architecture/boundary-baseline.json` (known debt, mostly the back office). The list may
only shrink: after moving a write into the owning context, run
`node scripts/check-boundaries.mjs --update` and commit the smaller baseline.

How to fix an entry:

1. Add the operation to the owning context's write API (`packages/db/src/modules/<ctx>.ts` when
   the worker needs it, otherwise a service exported by the owning Nest module).
2. Call it from the old place with the same transaction (or publish an event when the change
   may happen later).
3. `--update` the baseline; the integration tests must stay green.

Open items, largest first: back office (orders, payments, support, fulfilment, production,
finance writes), worker jobs (orders, payments), checkout (payments, returns), catalog admin
(pricing). New code must not add to the list.
