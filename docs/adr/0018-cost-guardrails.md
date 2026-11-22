# ADR-0018: Cost guardrails

- Status: Accepted
- Date: 2026-11-23

## Decision
BUDGET_CAP [XXXXX] PLN/month with alerts at 50 / 80 / 100%. Planned fixed costs (estimates, the
owner confirms real invoices):

| Item | Est. PLN/month |
| --- | --- |
| VPS 4 vCPU / 8 GB (ADR-0004) | 110-150 |
| GitHub Team, per seat | about 16 |
| Domain (yearly / 12) | 5-8 |
| Backblaze B2 second backup copy | 0 (free tier) |
| Cloudflare Free, R2 free tier, Brevo free, PostHog free tier, Better Stack free | 0 |

- No usage-billed compute. GitHub Actions spending limit 0; CI uses Turborepo caching to stay in
  the included Team minutes.
- PostHog per-product billing limits at the free tier; Brevo daily quota alert at 70% (210/300);
  R2 operation alerts; signed URL TTL <= 5 min against hot-linking.
- A weekly cost report job (worker) collects provider usage where an API exists and shows it in
  the admin cost dashboard.
