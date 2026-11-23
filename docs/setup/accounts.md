# External accounts

Owner fills in the "Owner" column. 2FA is required on every account. Values that come from these
accounts are never committed; they go to GitHub secrets, Terraform variables or the VPS env files.

| Account | Purpose | Env vars / secrets | 2FA | Cost tier | Needed from |
| --- | --- | --- | --- | --- | --- |
| GitHub organization (Team plan) | Repo, Actions, GHCR, rulesets | `TF_GITHUB_TOKEN` (Terraform), `GITHUB_TOKEN` (automatic) | yes | Team, per seat | now |
| Cloudflare | DNS, CDN, WAF, Tunnel, Access, R2, Turnstile | `CLOUDFLARE_API_TOKEN` (Terraform/CI only), `TUNNEL_TOKEN`, `CF_ACCESS_*`, `R2_*`, `TURNSTILE_*` | yes | Free (+ R2 free tier) | first deploy |
| Hetzner Cloud | Production VPS (ADR-0004) | `HCLOUD_TOKEN` (Terraform only) | yes | ~EUR 25-35/month | first deploy |
| Domain registrar | Apex domain ([TBD]) | name servers from Terraform output | yes | yearly | first deploy |
| Backblaze B2 | Second backup copy (ADR-0017) | backup keys (write-only) | yes | free tier | before first real order |
| Stripe | Payments (ADR-0008) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | yes | per transaction | S6 |
| Furgonetka | Shipping aggregator (ADR-0009) | `FURGONETKA_*` | yes | per parcel | S6/S7 |
| Fakturownia | Invoices + KSeF (ADR-0016) | `FAKTUROWNIA_API_TOKEN`, `FAKTUROWNIA_DOMAIN` | yes | subscription | S9 |
| Brevo | Email (300/day free) | `BREVO_API_KEY` | yes | free | S7 |
| Better Stack | Logs, traces, uptime | `OTEL_EXPORTER_OTLP_ENDPOINT`, source token | yes | free | S11 |
| PostHog EU, GA4, Search Console, Bing, Merchant Center | Analytics, SEO | `NEXT_PUBLIC_POSTHOG_*`, `NEXT_PUBLIC_GA4_MEASUREMENT_ID` | yes | free tiers | S11 |
| GUS BIR1 | NIP lookup | `GUS_API_KEY` | - | free | S6 |

Token scopes (least privilege):
- `CLOUDFLARE_API_TOKEN`: Zone (DNS, Zone Settings, Rulesets) edit for the shop zone; Account
  (Cloudflare Tunnel, Access: Apps and Policies, Access: Service Tokens, Turnstile, R2) edit.
- `TF_GITHUB_TOKEN`: fine-grained token on the repository with Administration, Environments,
  Secrets, Variables read/write.
- R2 state token: Object Read & Write on the `3dmini-terraform-state` bucket only.
