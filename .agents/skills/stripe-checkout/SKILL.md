---
name: stripe-checkout
description: 'Stripe Checkout, webhooks, refunds and the local payment simulator. Use when changing payments, webhook handling, refunds or the payment port.'
---

# stripe-checkout

- `apps/api/src/modules/payments/payments.service.ts`: `start()` creates a Checkout Session
  (idempotency key = payment id) when `STRIPE_SECRET_KEY` is set, otherwise the signed simulator.
- Webhook `POST /v1/webhooks/stripe`: raw body + signature check, event id into
  `processed_webhook_events` in the same transaction as `ShopService.settlePayment()`.
- Refunds are recorded by admin and executed by the worker (`payments.stripe-refund`) with
  idempotency key `refund:<id>`.
- Pin the API version (`2026-11-18.endive` for stripe@23.2.0). Confirm parameters against the
  Stripe docs/MCP before adding new ones. Runbook: `docs/runbooks/webhook-replay.md`.
