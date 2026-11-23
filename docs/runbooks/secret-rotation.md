# Runbook: secret rotation

Secrets live only in `/opt/3dmini/env/*.env` on the VPS and in GitHub environment secrets.
Rotate immediately on any leak suspicion, otherwise once a year.

| Secret | Where | How |
| --- | --- | --- |
| `APP_SECRET` | api.env | `openssl rand -hex 32`; invalidates simulator links and today's claim codes only |
| `STRIPE_SECRET_KEY` | api.env, worker.env | Stripe -> API keys -> roll key (old key valid 1 h) |
| `STRIPE_WEBHOOK_SECRET` | api.env | Webhook endpoint -> roll signing secret, deploy, then expire the old one |
| `FAKTUROWNIA_API_TOKEN` | worker.env | Fakturownia -> Ustawienia -> API -> new token |
| `TURNSTILE_SECRET_KEY` | api.env | Cloudflare -> Turnstile -> rotate |
| `SMTP_URL` (Brevo) | worker.env | Brevo -> SMTP keys -> new key |
| Database password | postgres.env, app.env | `ALTER ROLE app PASSWORD '...'`, update both files, restart |
| age backup key | password manager, GitHub `AGE_SECRET_KEY` | new key pair, update `AGE_RECIPIENT` on the VPS; keep the old private key until old dumps expire (35 days) |
| Cloudflare / Hetzner tokens | GitHub secrets | provider console, least privilege |

After rotating: `docker compose -f compose.prod.yaml up -d`, run `scripts/smoke.sh` against
production URLs, note the date in `docs/setup/accounts.md`.
