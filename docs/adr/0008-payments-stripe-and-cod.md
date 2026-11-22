# ADR-0008: Payments - Stripe Checkout Sessions (custom UI) + cash on delivery

- Status: Accepted (parameters verified against Stripe docs / MCP in slice S6)
- Date: 2026-11-23

## Decision
- Stripe Checkout Sessions API with the Payment Element in custom UI mode and the Express
  Checkout Element (product page, cart, checkout). Methods: card, Apple Pay, Google Pay, BLIK,
  Przelewy24, Link, PayPal where Stripe offers it for the account. No BNPL: such methods are
  disabled in the Dashboard and excluded in code.
- Stripe API version pinned in one constant, SDK pinned, upgrades through Renovate PRs.
- Session expiry 30 min; stock reservation TTL = expiry + 5 min (validated in settings).
- Idempotency-Key on every payment mutation, forwarded to Stripe.
- Webhooks: raw body + signature check; `processed_webhook_events` insert in the same
  transaction as the state change; out-of-order events re-fetch the object.
- COD (Poland only) outside Stripe: order goes to `awaiting_cod`, stock reserved; fee and max
  value from platform settings; blocked for customers with unpicked COD parcels; reconciled with
  Furgonetka COD payout reports.
- SAQ-A: card data only in Stripe iframes. Radar on. Refunds only from admin with step-up.

## Consequences
Each payment method is a kill-switch flag. Local dev runs without Stripe keys (checkout shows
"payments not configured"); with test keys `stripe listen` forwards webhooks.
