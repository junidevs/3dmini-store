# ADR-0017: Backups and restore testing

- Status: Accepted (must run before the first real order); implemented and amended by ADR-0031
- Date: 2026-11-23

## Decision
- WAL-G sidecar in production: continuous WAL archiving + nightly base backup to Cloudflare R2,
  encrypted client-side. Nightly `pg_dump` (custom format) encrypted with `age` to R2, plus a
  second copy at Backblaze B2 (free tier). Only write-only credentials and the public encryption
  key live on the VPS.
- Weekly GitHub Actions job restores the latest dump into a throwaway PostgreSQL container and
  runs sanity queries (row counts, latest order timestamp, settings checksum).
- Targets: RPO <= 5 min, RTO <= 2 h. Runbook: `docs/runbooks/restore-from-backup.md`.
