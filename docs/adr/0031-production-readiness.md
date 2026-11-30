# ADR-0031: Production readiness - storage, env, 3D pipeline, backups, delivery, boundaries

- Status: accepted; decision 9 superseded by ADR-0032
- Date: 2026-11-28
- Context: owner review "architecture, structure, scalability, pipelines, Terraform, production
  and open source"; the product page froze while orbiting the 3D model

## Context

A review of the repository against production found gaps between the ADRs and the code:
WAL-G (ADR-0017) was not deployed (RPO was 24 h, not 5 min), uploaded files lived on a local
volume with no backup, the R2 StoragePort adapter (ADR-0012) did not exist, the storefront and
admin read `process.env` without validation, CI tested images it then rebuilt for deployment,
deploys restarted every container, Terraform had no monitoring and was applied from a laptop,
and the "module owns its tables" rule (AGENTS.md) was a convention only (55 cross-context
writes). The 3D freeze came from serving the raw upload (1.43M triangles; 3M in the Meshy
source), a render loop through an unstable callback and a 30 fps ticker running with nothing
animated.

## Decisions

1. **Env validation at boot.** `createServerEnv` (`@3dmini/contracts`, on `@t3-oss/env-core`)
   for api, worker and the migrate job; `@t3-oss/env-nextjs` for web and admin, imported by
   `instrumentation.ts`, so an invalid deploy fails its health check and rolls back. Empty
   strings count as unset; values are never echoed. Production rules: no `[XXXXX]`, https URLs,
   live Stripe keys, Access settings, S3 storage, real SMTP, 32-character secrets.
2. **StoragePort** `@3dmini/storage`: local and S3-compatible adapters (SigV4 via aws4fetch,
   bounded retries and timeouts), shared by api and worker. Production uses private R2 buckets;
   the API streams public keys (immutable, cached by Cloudflare); `private/` keys are never
   served.
3. **3D optimisation pipeline.** An upload is stored privately and publishes
   `media.model_uploaded` in the same transaction; the worker optimises it in a worker thread
   (heap and time limits): dedup/weld, stepwise simplification, WebP textures, meshopt, asset id
   watermark. Budgets: desktop 300k triangles / 2K textures / 12 MB, phone 60k / 1K / 3 MB,
   sources above 8M triangles refused. Only `ready` media are public; failures carry a reason
   shown in the admin. Migration 0007 re-queues existing uploads. The viewer picks the low
   variant on phones and SD, ticks only while something moves, degrades pixel ratio before
   effects and releases the model cache; an E2E budget test guards the idle main thread.
4. **Backups** (implements ADR-0017): PostgreSQL image with pinned, checksum-verified WAL-G;
   continuous archiving (`archive_timeout=300`) and a nightly base backup, PGP-encrypted with
   the public key only; nightly age-encrypted dump to R2 and B2; nightly media copy to B2;
   Better Stack heartbeats. R2 tokens cannot be write-only, so the backups bucket gets a 30-day
   bucket lock and a 35-day lifecycle. Proven by `scripts/pitr-drill.sh` on every CI run and a
   weekly production drill of both the dump and WAL-G (`docs/runbooks/backups.md`).
5. **Build once, deploy what was tested.** On main each image is built once with SBOM,
   provenance and a GitHub artifact attestation; the stack tests (smoke, E2E, Lighthouse, both
   drills) run on those images; promotion only retags. `deploy.yml` verifies every attestation
   (this repository, signed by `ci.yml`) and passes the digests; `deploy.sh` refuses other
   digests. Pull requests run quality and integration in parallel on affected packages.
6. **Zero-downtime deploys** on the single VPS: api, web and admin are replaced start-first
   (new container healthy before the old one stops); the worker is recreated; PostgreSQL and
   cloudflared restart only when their own configuration changes (`POSTGRES_IMAGE_TAG`).
   Rehearsed locally with a registry: 726 probes during deploy, broken release and rollback,
   0 failed.
7. **Terraform** applies only through the workflow in the `production` environment (owner
   approval), with a nightly drift check; new `monitoring` stack (Better Stack monitors and
   heartbeats).
8. **Module boundaries.** One Nest module per context (acyclic imports). Table owners are
   declared in `scripts/check-boundaries.mjs`; new cross-context writes fail CI, the 47 known
   ones are frozen in `docs/architecture/boundary-baseline.json` and may only shrink. First
   extraction: the inventory write API in `packages/db/src/modules/inventory.ts`, the only
   writer of the stock tables (`docs/architecture/modules.md`).
9. **Open source scope.** Packages first, not the shop: `@3dmini/three` no longer depends on the
   shop contracts (own `StageAtmosphere` type, English defaults, peer dependencies) and
   `@3dmini/storage` is self-contained; both have README and an MIT `LICENSE` with the holder
   `[XXXXX]` and stay `"private": true` until the owner decides. The git history passes
   gitleaks (two reviewed false positives in `.gitleaksignore`). `SECURITY.md`,
   `CONTRIBUTING.md` added.

## Consequences

- First production deploy needs a fresh PostgreSQL volume (Debian image; Alpine-created data
  directories use another collation library) and the new env files (`walg.env`, `admin.env`).
- A local-only demo can no longer run with `APP_ENV=production` (storage must be s3).
- Owner decisions still open: the licence and copyright holder for the packages, whether the
  shop itself is ever open-sourced, and a staging environment (ADR-0004
  plans one production environment; a small staging VPS is recommended before real payments).
- Deferred: plain-CSS theming of `@3dmini/three` (it still uses Tailwind utility classes and
  the shop tokens; changing it needs a visual comparison), moving the remaining 47 back-office
  and worker writes into their owning contexts, rendering the stage in a worker
  (OffscreenCanvas), CODEOWNERS (needs the GitHub handles).
