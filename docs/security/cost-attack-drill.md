# Cost-attack drill (S11)

Goal: prove that no anonymous request pattern can create unbounded cost (e-mail quota, storage,
CPU, paid APIs) - threat model "cost attacks: asset hot-linking, search abuse, email flooding".

## Automated

`node scripts/cost-drill.mjs` (local stack or staging) bursts the expensive endpoints and
expects a 429 before the burst ends, plus refusal of oversized bodies and unbounded lists:

| Endpoint | Limit | Why |
| --- | --- | --- |
| `POST /auth/magic-link` | 5/min per IP + Turnstile | every call sends an e-mail |
| `POST /support/tickets` | 5/min + Turnstile | e-mail + staff time |
| `POST /stock-alerts` | 10/min + Turnstile | e-mail when stock returns |
| `POST /cart/coupon` | 10/min | brute force |
| `POST /orders/lookup` | 10/min | enumeration |
| `POST /checkout` | 10/min + Turnstile | reservations, payment sessions |
| JSON bodies | 64 kB (api), 1 MB (proxy) | memory |
| uploads | 10 MB claims, 25 MB admin media | storage |
| lists | `limit <= 100` | CPU |

Result on the local stack (2026-11-23): all 8 checks passed; k6 drop test 12,121 requests,
0 server errors, api p95 139 ms, page p95 652 ms, no negative or over-reserved stock.

## Manual (staging, before launch)

1. Cloudflare rate-limit rule on `/api/checkout` and `/api/auth/*` triggers before the app limit.
2. Brevo daily quota alert at 70% (`email.daily_quota_alert_pct`) reaches the owner.
3. Stock-alert worker sends at most `STOCK_ALERT_BATCH` e-mails per 5 minutes.
4. PostHog project has per-product limits set; GitHub Actions spending limit = 0.
5. R2 bucket: no public listing, media cached at the edge; hot-linking check with a foreign
   `Referer`.
6. Budget alerts at 50/80/100% of the monthly cap (admin -> Koszty usług, weekly e-mail).
