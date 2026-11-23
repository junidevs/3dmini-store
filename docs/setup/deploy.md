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
