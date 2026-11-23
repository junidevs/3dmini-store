# ADR-0025: Storefront commerce UI, payment simulator flow and ops back office

- Status: accepted
- Date: 2026-11-23
- Slices: S4-S10 (local scope, no production integrations)

## Context

The api already exposed cart, checkout, payment simulator, orders, returns, support and the
admin operations endpoints (ADR-0023). The owner asked for a finished product that runs
locally on mocks: a storefront where a full purchase can be made and an admin panel that
covers the whole platform, in the ElevenLabs minimal style (Geist, light and dark mode).

## Decisions

1. **Client islands for interactive commerce.** Cart drawer, checkout, order page, account
   and contact form are client components using TanStack Query against the same-origin
   `/api/*` proxy. Catalog, product, help and info pages stay server-rendered (RSC). Only the
   client namespaces of the messages are shipped to the browser.
2. **No prices from the browser.** The checkout sends address, method ids and consents only;
   every amount on screen comes from `/checkout/summary` and `/cart` (zero-trust pricing).
   An `Idempotency-Key` is generated once per checkout form and per withdrawal/claim form.
3. **Payment simulator page** (`/platnosc/[id]`, `/en/pay/[id]`) is a server component with a
   Server Action calling the signed simulator endpoint, which runs the same code path as the
   future Stripe webhook. The order lookup token travels in the redirect URL so a guest lands
   on the order page without logging in; the page sets `referrer: no-referrer`.
4. **Guest access to orders**: lookup token (from checkout) or number + e-mail. After a
   lookup the e-mail is kept in `sessionStorage` for that tab only, never in the URL.
5. **Withdrawal function** (Art. 11a CRD): the button "Odstąp od umowy tutaj" is always shown
   on the order page and reachable from the footer and the help page; the second step is
   "Potwierdź odstąpienie". Wording still awaits the lawyer (PLAN open questions).
6. **Claims**: a per-day verification code is shown, the customer writes it on paper next to
   the item; photos are uploaded through the proxy (10 MB limit for that route only) and are
   stored privately; staff view them through an admin-only proxy route.
7. **Magic link sign-in needs one click** on the landing page, so mail scanners that prefetch
   links cannot consume the single-use token.
8. **Ops back office** (admin): orders list/detail with the line state machine, shipments
   (fake Furgonetka label, ship, deliver, EPR packaging grams), refunds (owner), production
   kanban, returns and claims with decisions, support tickets with replies, customers,
   coupons (owner), unit costs and margins (owner), monthly finance report with CSV downloads.
9. **Worker DB pool**: consumer handlers must use the transaction they are given for every
   query. A second pool connection inside a handler deadlocked the pool (5 connections shared
   with pg-boss) once several event queues ran at the same time; the worker pool is now 10
   and `brand()` reads through the transaction. `scripts/e2e-flow.mjs` checks that all
   customer e-mails reach Mailpit.
10. **SEO basics**: `sitemap.xml` with hreflang alternates, `robots.txt` excluding checkout,
    order, account and payment paths, JSON-LD Product/Offer on product pages (nonce, `<`
    escaped).

## Consequences

- A full purchase, fulfilment, withdrawal and refund can be exercised locally with
  `node scripts/e2e-flow.mjs` against `docker compose up --build`.
- Stripe, Furgonetka, Fakturownia/KSeF, passkeys and analytics remain adapters/fakes until the
  owner provides accounts (production phase).
- Seed adds `help:faq` and `legal:{privacy,withdrawal,shipping,imprint}` pages as DRAFT
  placeholders; real legal texts are owner/lawyer input.
