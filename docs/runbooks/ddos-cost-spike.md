# Runbook: DDoS or cost spike

The origin has no public IP (Cloudflare Tunnel) and compute is fixed price, so most spikes cost
capacity, not money. Every usage-billed service has a cap (ADR-0018).

1. Cloudflare -> Security -> Events: find the paths and countries. Enable "Under attack" mode
   for the zone if the shop is unusable.
2. Expensive paths: `/api/checkout`, `/api/auth/*`, `/api/stock-alerts`, `/api/support/tickets`,
   search index, media. Tighten the Cloudflare rate-limit rule (Terraform `cloudflare` stack)
   and/or the app limits (`@RateLimit` per route class in the api).
3. E-mail flood (magic links, stock alerts, contact form): Brevo daily quota page. The worker
   caps stock alerts per run (`STOCK_ALERT_BATCH`); Turnstile protects sign-in, checkout,
   claims, contact and alerts. Stop the source with a flag (`checkout.enabled`,
   `maintenance.mode`).
4. R2: no egress fees, but operations are billed - check R2 metrics; media are cached at the
   edge with long cache headers.
5. Afterwards: enter the spend in admin -> Koszty usług and write an incident note. The cost
   drill (`docs/security/cost-attack-drill.md`) checks these limits before launch.
