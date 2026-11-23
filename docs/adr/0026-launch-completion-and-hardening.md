# ADR-0026: Launch completion (S2-S11 gaps) and hardening

- Status: accepted
- Date: 2026-11-23
- Slices: remaining P0 items of S2, S4-S6, S8-S11 and the deferred Phase 2 follow-ups

## Context

After ADR-0025 the local product covered the main purchase flow, but several P0 items from
SPEC.md / MASTER_PROMPT were missing: waitlists and wishlist, passkeys, saved addresses, GDPR
self-service, the real payment adapter, reconciliation, production catalogs and print queue,
packaging/EPR, CSV import/export, schedules, cost dashboard, analytics with consent, Merchant
feed, AR, the asset pipeline and the S11 hardening (k6, restore drill, pentest checklist,
cost-attack drill). The owner asked to finish the whole plan.

## Decisions

1. **PaymentPort with a real Stripe adapter.** `PaymentsService` creates a hosted Stripe
   Checkout Session (one line with the server total, idempotency key = payment id, API version
   pinned to `2026-11-18.endive` for stripe@23.2.0) when `STRIPE_SECRET_KEY` is set; otherwise
   the signed simulator. Settlement code is shared (`ShopService.settlePayment`). Webhooks use the
   raw body, signature check and `processed_webhook_events` in the same transaction. Refunds are
   recorded in admin and executed by the worker with idempotency key `refund:<id>`.
   Express Checkout: wallets (Apple Pay, Google Pay, Link, PayPal) are shown by the hosted
   Checkout page; the embedded Express Checkout Element on the product page needs a live
   account for domain verification and stays a follow-up once Stripe is connected.
2. **Passkeys** (@simplewebauthn 14): discoverable credentials, single-use server-side
   challenges (5 min), public keys only, shared session issuance with magic links
   (`AuthService.openSession`), login alert e-mail for a new device.
3. **Account self-service**: wishlist, saved addresses with company NIP, profile + marketing
   consent, GDPR export (JSON) and delete (orders/invoices stay for 5 years, unlinked).
4. **Stock alerts and drop waitlists** in one table (`stock_alerts`), position computed in SQL
   (microsecond timestamps), sent by the worker every 5 minutes with a batch cap or released
   manually for a drop. Limited products are announced 30 days before `publishAt` with a
   countdown; carts still refuse them until the window opens.
5. **Production**: printers, resins, print jobs (`PRINT_JOB_FLOW`), resin consumption and
   low-resin tasks, pick list and packing slip, pack-out with the packaging catalog (grams per
   material for EPR), pack-out photos, insured value = order total.
6. **Admin tasks** (`admin_tasks`) as the human work queue: reconciliation mismatches, Stripe
   disputes, EPR gaps/expiry, low resin, credit notes for the invoicing SaaS.
7. **Reconciliation** from normalised payout CSVs (Stripe or carrier COD reports) with pure,
   tested matching (`reconcile()`); **credit notes** per refund (KOR numbering) by the worker.
8. **InvoicingPort**: `FakturowniaAdapter` (REST `invoices.json`) behind env flags; KSeF goes
   through the SaaS. The field set must be checked on a test account before production.
9. **CSV import/export** with a mandatory dry run, `text/csv` bodies with their own 2 MB limit,
   formula-injection-safe export, prices through `setPrices` (Omnibus history) and stock through
   `adjustStock` (reason "correction").
10. **Analytics after consent**: GA4 with Consent Mode v2 (default denied) and PostHog EU via the
    public capture API, keys read at runtime; UTM/click ids stored on orders. Search engines:
    `SITE_INDEXABLE` switch (demo stays `noindex`), Merchant Center RSS feed, IndexNow key file
    and pings on publish, BreadcrumbList/Organization/MerchantReturnPolicy structured data.
11. **AR without libraries**: Quick Look (USDZ) and Scene Viewer intent with true size
    (`resizable=false`); **asset pipeline** script (dedup, weld, meshopt, simplify, watermark,
    budgets) + `asset-pipeline.yml`.
12. **Hardening**: Playwright + axe (WCAG 2.2 AA) and Lighthouse CI in the stack job, k6 drop
    test, `scripts/cost-drill.mjs`, restore drill (local, CI and weekly from R2), nightly
    encrypted backups (age + rclone, cron from cloud-init), runbooks, pentest checklist,
    compliance register.
13. **Self-hosted fonts** (`next/font/local`, OFL files committed, Polish glyphs verified).
14. **Agent setup**: 21 skills in `.agents/skills` (linked to `.claude/skills` and
    `.cursor/skills` by `scripts/prepare.mjs`), 6 subagents, 5 commands, hooks that block edits
    to applied migrations and `.env` files, format + typecheck after edits, verify on stop.

## Consequences

- Verified locally: verify:quick 36/36, integration 42/42 (incl. Stripe webhook signatures),
  `scripts/e2e-flow.mjs` 67/67, Playwright 4/4 with axe, Lighthouse a11y/perf budgets, k6 (12k
  requests, 0 errors, api p95 139 ms), cost drill 8/8, restore drill green.
- Production still needs the owner's accounts and data: Stripe, Furgonetka, Fakturownia, Brevo,
  PostHog/GA4, R2/B2 backups, server, domain and company data (`[XXXXX]`).
- WAL-G continuous archiving (RPO 5 min) is not enabled yet; nightly dumps give RPO 24 h.
- USDZ, poster and turntable generation need a Blender step in the asset pipeline.
