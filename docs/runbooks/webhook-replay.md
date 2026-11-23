# Runbook: Stripe webhook replay

Symptoms: orders stay "Czeka na płatność" although the customer paid; alert "webhook lag > 60 s".

1. Stripe Dashboard -> Developers -> Webhooks -> endpoint `https://<apex>/api/webhooks/stripe`
   -> failed deliveries. 403 = signature mismatch (wrong `STRIPE_WEBHOOK_SECRET`), 5xx = api down.
2. Fix the cause, then resend the failed events (Dashboard "Resend" or
   `stripe events resend evt_...`).
3. Replays are safe: `processed_webhook_events` stores each event id in the same transaction as
   the state change; a duplicate answers `{"received":true,"result":"duplicate"}`.
4. Payment captured after the reservation expired: lines become "backordered" when stock is
   gone - contact the customer (ticket) or refund from the order page.
5. Never mark payments as paid by hand in SQL - replay, so the outbox events (e-mails, invoice,
   production queue) run.

Subscribed events (configure in Stripe): `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
`checkout.session.expired`, `charge.dispute.created`.
