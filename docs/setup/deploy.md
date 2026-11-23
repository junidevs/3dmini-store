# GitHub, CI/CD and production deploy

## 1. First push (CI starts automatically)

1. Create the GitHub organization `3dmini-store` (Team plan) and an **empty private** repository `3dmini-store`
   (no README, no licence - the history already exists locally).
2. Push:
   ```bash
   git remote add origin git@github.com:3dmini-store/3dmini-store.git
   git push -u origin main
   ```
3. These workflows run on the push with no secrets at all:
   - **CI** - Verify (format, lint, typecheck, unit + integration tests, build, OpenAPI
     freshness), Docker stack smoke test (`docker compose up --build` + `scripts/smoke.sh`),
     Publish images to `ghcr.io/3dmini-store/3dmini-{migrate,api,worker,web,admin}` (main only).
   - **Security** - gitleaks, osv-scanner, Semgrep (also weekly on Monday).
   - **Release** - release-please opens a release PR with the next version and CHANGELOG.md.
   - **Terraform** - fmt + validate of all three stacks (when `infra/terraform` changes).
   - **Deploy** - skipped until `DEPLOY_ENABLED=true`.
4. Repository settings needed once (or let the Terraform `github` stack set them):
   - Settings -> Actions -> General -> Workflow permissions: "Read repository contents" and
     "Allow GitHub Actions to create and approve pull requests" (release-please).
   - Organization billing: Actions spending limit 0 (ADR-0018).
   - Install the Renovate GitHub App for the repository.

Note: PRs opened by release-please with `GITHUB_TOKEN` do not trigger CI by GitHub design; run
CI on them with "Re-run" or close/reopen, or give release-please a fine-grained PAT later.

## 2. Terraform (manual apply, owner)

State lives in Cloudflare R2. Create the bucket `3dmini-terraform-state` once by hand, then:

```bash
cp infra/terraform/backend.hcl.example infra/terraform/backend.hcl   # fill the account id
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...               # R2 token for the state bucket
cd infra/terraform/<stack>
terraform init -backend-config=../backend.hcl -backend-config="key=<stack>.tfstate"
terraform plan && terraform apply
```

Order: `github` (import the repo first: `terraform import github_repository.repo 3dmini-store`),
`hetzner` (verify server type price/stock first, ADR-0004), `cloudflare` (set the registrar
name servers to output `zone_name_servers`). Variables per stack are in `variables.tf`; keep
them in a git-ignored `terraform.auto.tfvars`.

## 3. VPS preparation (once)

1. `ssh` through Access: `cloudflared access ssh --hostname ssh.<apex>` (or break-glass IP).
2. As `deploy` in `/opt/3dmini`: create `deploy.env` and `env/*.env` from
   `infra/deploy/*.example` (all values from Terraform outputs or `openssl rand`).
3. `docker login ghcr.io` with a read-only package token of the organization.

## 4. Enable automatic deploys

Set repository secrets in the `production` environment: `DEPLOY_SSH_PRIVATE_KEY`,
`DEPLOY_SSH_KNOWN_HOSTS`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (Terraform output of
the deploy service token); variables `DEPLOY_SSH_HOSTNAME=ssh.<apex>` and `DEPLOY_ENABLED=true`.
From then on every green CI run on main deploys: pull -> migrate -> up -> health check ->
automatic rollback to the previous tag on failure (`infra/deploy/deploy.sh`).

Production refuses to boot while required env values are missing or `[XXXXX]`, and the admin
API refuses `ADMIN_AUTH_MODE=dev` when `APP_ENV=production`.

## 5. Payments, invoices, analytics (switch on with credentials)

- Stripe: `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` in `env/api.env`, the secret key also in
  `env/worker.env` (refunds). Webhook endpoint `https://<apex>/api/webhooks/stripe` with the
  events listed in `docs/runbooks/webhook-replay.md`. Enable card, BLIK, Przelewy24, Apple Pay,
  Google Pay, Link and PayPal in the Stripe Dashboard (payment method settings) and verify the
  Apple Pay domain. Test first with `sk_test_` keys and `stripe listen` locally.
- Fakturownia: `FAKTUROWNIA_DOMAIN` + `FAKTUROWNIA_API_TOKEN` in `env/worker.env`; enable the
  KSeF integration in Fakturownia. Check one test invoice before going live (ADR-0026).
- Analytics: `GTM_CONTAINER_ID` (Google Tag Manager, configure GA4/Ads tags inside the
  container) or `GA4_MEASUREMENT_ID` (GA4 without GTM; ignored when GTM is set),
  `POSTHOG_KEY`, `POSTHOG_HOST` in `env/web.env` - all loaded only after cookie consent, with
  Consent Mode v2 (`ad_*` stay denied: the banner has no marketing category yet).
  `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` add the Search Console / Bing meta tags.
  `SITE_INDEXABLE=true` only when demo content is gone. Add these names to
  `infra/deploy/env/web.env.example` (agent hooks block editing `.env*` files).
- IndexNow: the same random `INDEXNOW_KEY` in `env/web.env` and `env/worker.env`.

## 6. Backups and restore drill

1. Create an age key pair on your laptop: `age-keygen -o backup-key.txt`. Store the private key
   in the password manager and as the GitHub secret `AGE_SECRET_KEY`; put the public key
   (`age1...`) into `/opt/3dmini/env/backup.env` (`AGE_RECIPIENT`).
2. On the VPS as `deploy`: `rclone config` with write-only R2 (and B2) credentials, names as in
   `infra/deploy/env/backup.env.example`. Cron from cloud-init runs `backup.sh` at 02:30.
3. Run once by hand: `bash /opt/3dmini/backup.sh`, then the workflow "Restore drill" (secrets
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` - read-only token, `R2_ENDPOINT`, `R2_BUCKET`;
   variable `BACKUPS_ENABLED=true`). It must be green before the first real order.

## 7. 3D asset pipeline

Workflow "Asset pipeline" (manual): upload the source GLB to the private bucket, run the workflow
with `source_key` and `asset_id`; it publishes `models/<asset_id>/high.glb` and `low.glb` to the
media bucket after the budget check. Secrets `R2_ASSETS_ACCESS_KEY_ID`,
`R2_ASSETS_SECRET_ACCESS_KEY`, `R2_BUCKET_PRIVATE`, `R2_BUCKET_MEDIA`; variable
`ASSETS_ENABLED=true`.

## 8. Before launch

Work through `docs/security/pentest-checklist.md`, `docs/security/cost-attack-drill.md` and
`docs/compliance.md` on staging; run `k6 run load/k6-drop.js` against staging.
