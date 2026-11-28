# Security policy

## Reporting a vulnerability

Please do **not** open a public issue. Report privately through GitHub (Security -> Report a
vulnerability) or by e-mail to `[XXXXX]`. Include steps to reproduce and the affected version or
commit. You will get an answer within 3 working days; fixes for confirmed issues are released as
soon as possible and credited if you wish.

## Scope

The storefront, admin, API, worker and the packages in this repository. Out of scope: findings
that need a compromised staff account or device, denial of service by volume, and issues in
third-party services (Stripe, Cloudflare, Better Stack) - report those to the vendor.

## What protects production

- Threat model and checklist: `docs/security/threat-model.md`, `docs/security/`.
- Every service validates its environment at boot and refuses placeholder or unsafe values in
  production (ADR-0031). Secrets never live in the repository (`.env*` is blocked by hooks;
  gitleaks scans the full history in CI).
- Images are built once in CI with SBOM, provenance and a GitHub artifact attestation; the
  deploy verifies the attestation and the digests before anything runs on the server.
- The origin is reachable only through Cloudflare Tunnel; the admin and SSH sit behind
  Cloudflare Access.
- Backups are encrypted with public keys only on the server; the R2 bucket lock keeps them
  undeletable for 30 days (`docs/runbooks/backups.md`).
