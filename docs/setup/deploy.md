# GitHub, CI/CD and production deploy

## 1. First push (CI starts automatically)

1. Create an **empty** repository on GitHub (no README, no licence: both are in the history).
2. Push:
   ```bash
   git remote add origin git@github.com:<owner>/<repository>.git
   git push -u origin main
   ```
3. These workflows run on the push with no secrets at all:
   - **CI** - quality and integration tests; on main it publishes
     `ghcr.io/<owner>/3dmini-{migrate,api,worker,web,admin,postgres}` with attestations, then
     runs the Docker stack tests on those images. Attestations need a public repository (or
     GitHub Enterprise Cloud), so on other private plans the image job fails.
   - **Security** - gitleaks, osv-scanner, Semgrep (also weekly on Monday).
   - **Release** - skipped until `RELEASE_ENABLED=true` (and the workflow permission below);
     then release-please opens a release PR with the next version and CHANGELOG.md.
   - **Terraform** - fmt + validate of all four stacks (when `infra/terraform` changes).
   - **Deploy** - skipped until `DEPLOY_ENABLED=true`.
4. Repository settings needed once (or let the Terraform `github` stack set them):
   - Settings -> Actions -> General -> Workflow permissions: "Read repository contents" and
     "Allow GitHub Actions to create and approve pull requests" (release-please).
   - Settings -> Advanced Security (or Code security): enable private vulnerability
     reporting, secret scanning and push protection.
   - Settings -> Rules: protect `main` (pull request, required CI and Security checks).
   - Settings -> Actions: require approval for workflows from all outside contributors.
   - Billing: Actions spending limit 0 (ADR-0018).
   - Install the Renovate GitHub App for the repository.

Note: PRs opened by release-please with `GITHUB_TOKEN` do not trigger CI by GitHub design; run
CI on them with "Re-run" or close/reopen, or give release-please a fine-grained PAT later.

## 2. Terraform (owner approves every apply)

**Private repository only.** Plans print staff e-mails and server addresses, and Actions logs
of a public repository are public, so plan, drift and apply are skipped there (ADR-0032). The
same applies to the restore drill workflow in section 6. Run them from a private copy, and
set `visibility` in `infra/terraform/github` for the repository you manage.

State lives in Cloudflare R2. Create the bucket `3dmini-terraform-state` once by hand. After the
first bootstrap from a laptop (below), applies run only through the workflow "Terraform"
(`workflow_dispatch`, input `apply=<stack>`): it plans and applies in the `production`
environment, so set **required reviewers** on that environment (you approve each apply). A
nightly run plans every stack and fails on drift (changes made by hand in a dashboard).
Secrets: `TF_STATE_ACCESS_KEY_ID`, `TF_STATE_SECRET_ACCESS_KEY`, `TF_STATE_ENDPOINT`,
`TF_VARS_JSON` (`{"cloudflare": {...}, "monitoring": {...}}`), `CLOUDFLARE_API_TOKEN`,
`HCLOUD_TOKEN`, `TF_GITHUB_TOKEN`, `BETTERUPTIME_API_TOKEN`; variable `TF_PLAN_ENABLED=true`.

Bootstrap (once, from a laptop):

```bash
cp infra/terraform/backend.hcl.example infra/terraform/backend.hcl   # fill the account id
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...               # R2 token for the state bucket
cd infra/terraform/<stack>
terraform init -backend-config=../backend.hcl -backend-config="key=<stack>.tfstate"
terraform plan && terraform apply
```

Order: `github` (import the repo first: `terraform import github_repository.repo 3dmini-store`),
`hetzner` (verify server type price/stock first, ADR-0004), `cloudflare` (set the registrar
name servers to output `zone_name_servers`), `monitoring` (Better Stack monitors and
heartbeats; outputs `backup_heartbeat_url`, `restore_drill_heartbeat_url`). Variables per stack
are in `variables.tf`; keep them in a git-ignored `terraform.auto.tfvars`.

## 3. VPS preparation (once)

1. `ssh` through Access: `cloudflared access ssh --hostname ssh.<apex>` (or break-glass IP).
2. As `deploy` in `/opt/3dmini`: create `deploy.env` and `env/*.env` from
   `infra/deploy/*.example` (all values from Terraform outputs or `openssl rand`): `app.env`
   (incl. R2 media bucket: `STORAGE_DRIVER=s3`, `S3_*`), `api.env`, `worker.env`, `web.env`,
   `admin.env`, `postgres.env`, `walg.env`, `backup.env`, `cloudflared.env`; plus
   `env/walg-public.asc` (see section 6). `chmod 600 env/*`.
3. `docker login ghcr.io` with a read-only package token of the organization.
4. Fresh database volume: the production PostgreSQL image is Debian-based (WAL-G needs glibc).
   Never reuse a data directory created by the Alpine image (different collation library).

## 4. Enable automatic deploys

Set repository secrets in the `production` environment: `DEPLOY_SSH_PRIVATE_KEY`,
`DEPLOY_SSH_KNOWN_HOSTS`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (Terraform output of
the deploy service token); variables `DEPLOY_SSH_HOSTNAME=ssh.<apex>` and `DEPLOY_ENABLED=true`.
From then on every green CI run on main deploys the images CI tested: the workflow verifies
each image's GitHub attestation (built by `ci.yml` of this repository) and passes the digests;
`deploy.sh` refuses pulled images with another digest, migrates, replaces api, web and admin
start-first (no downtime), recreates the worker, checks health and rolls back to the previous
tag on failure (`infra/deploy/deploy.sh`). PostgreSQL restarts only when `POSTGRES_IMAGE_TAG`
in `deploy.env` changes.

Every service validates its env at boot (ADR-0031: `@t3-oss/env-core` / `env-nextjs`) and refuses
to start in production with missing or `[XXXXX]` values, http URLs, test Stripe keys, local
storage or `ADMIN_AUTH_MODE=dev`; the failed health check then rolls the deploy back.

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

The full process (layers, keys, retention, restores) is in `docs/runbooks/backups.md`. Setup:

1. Keys on your laptop: `age-keygen -o backup-key.txt` (dumps) and a PGP key for WAL-G
   (`gpg --quick-gen-key "3dmini backups" rsa4096 encr never`, then
   `gpg --armor --export` / `--export-secret-keys`). Private keys go to the password manager and
   the GitHub secrets `AGE_SECRET_KEY` and `WALG_PGP_PRIVATE_KEY`; the public ones to the VPS:
   `AGE_RECIPIENT` in `env/backup.env` and the file `env/walg-public.asc`.
2. R2 tokens: WAL-G (`env/walg.env`, Object Read & Write on the backups bucket), rclone remotes
   as in `infra/deploy/env/backup.env.example` (B2 application key: writeFiles + listFiles only).
3. `BACKUP_HEARTBEAT_URL` in `env/backup.env` and the secret `RESTORE_DRILL_HEARTBEAT_URL` from
   the Terraform `monitoring` outputs.
4. Run once by hand: `bash /opt/3dmini/backup.sh`, then the workflow "Restore drill" (secrets
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` - read-only token, `R2_ENDPOINT`, `R2_BUCKET`;
   variable `BACKUPS_ENABLED=true`). Both drills must be green before the first real order.

## 7. 3D asset pipeline

Uploading a GLB in the admin is enough: the source is stored privately and the worker optimises
it into a desktop (300k triangles, 2K textures) and a phone variant (60k, 1K) within seconds
(ADR-0031). The manual workflow "Asset pipeline" remains for KTX2 / USDZ / turntable renders:
secrets `R2_ASSETS_ACCESS_KEY_ID`, `R2_ASSETS_SECRET_ACCESS_KEY`, `R2_BUCKET_PRIVATE`,
`R2_BUCKET_MEDIA`; variable `ASSETS_ENABLED=true`.

## 8. Before launch

Work through `docs/security/pentest-checklist.md`, `docs/security/cost-attack-drill.md` and
`docs/compliance.md` on staging; run `k6 run load/k6-drop.js` against staging.
