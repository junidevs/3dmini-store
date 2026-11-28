# Backups: the whole process

Decisions: ADR-0017 (backups and restore testing), ADR-0031 (WAL-G, media copy, monitoring).
Targets: **RPO <= 5 min** for the database, 24 h for media; **RTO <= 2 h**.

## What is backed up, where, how often

| Layer | What | When | Where | Encryption | Retention |
| --- | --- | --- | --- | --- | --- |
| 1. WAL archive | every committed transaction | continuously; a segment is closed at least every 5 min (`archive_timeout=300`) | R2 `3dmini-backups/wal-g/wal_005/` | PGP, server has the public key only | 35 days |
| 2. Base backup | physical copy of the cluster (start point for replay) | nightly 02:30 Europe/Warsaw | R2 `3dmini-backups/wal-g/basebackups_005/` | PGP | 35 days |
| 3. Logical dump | `pg_dump -Fc` of the database | nightly 02:30 | R2 `3dmini-backups/db/` and Backblaze B2 | age, public key only | 35 days (R2), B2 lifecycle |
| 4. Media copy | product photos, optimised 3D models, private 3D sources | nightly 02:30 | B2 `media/` (copy, never deletes) | provider-side (B2 SSE) | B2 lifecycle |

Layers 1 and 2 give point-in-time recovery; layer 3 is an independent, simple restore path
(any PostgreSQL 17, no WAL-G needed) and the second provider; layer 4 covers files, which live
in R2 (the apps refuse to start in production with local file storage).

## Moving parts

- **PostgreSQL** (`infra/deploy/compose.prod.yaml`, image = Dockerfile target `postgres`):
  `archive_mode=on`, `archive_command=wal-g wal-push %p`, WAL-G config in `env/walg.env`,
  public PGP key mounted from `env/walg-public.asc`. If an archive upload fails, PostgreSQL keeps
  the segment and retries; nothing is lost while the disk has room (watch disk usage alerts).
- **Nightly job** `infra/deploy/backup.sh` (cron from `cloud-init.yaml`, log
  `/var/log/3dmini/backup.log`, rotated weekly): base backup -> dump + age -> R2 + B2 -> media
  copy -> Better Stack heartbeat. Any failing step pings `<heartbeat>/fail`, which alerts at
  once; a missing run alerts after the 3 h grace period.
- **Protection against deletion**: R2 API tokens cannot be write-only, so the backups bucket has
  a **bucket lock** (objects cannot be deleted or overwritten for 30 days) and a lifecycle rule
  (deleted after 35 days), both in `infra/terraform/cloudflare`. The B2 key can write and list,
  not delete or read. Base backups and WAL age together, so every kept base backup still has
  the WAL it needs.
- **Keys**: private keys (age and PGP) are never on the server. They live in the owner's
  password manager and as GitHub secrets `AGE_SECRET_KEY`, `WALG_PGP_PRIVATE_KEY` (used only by
  the restore drill). Losing them makes the backups unreadable: keep two copies.

## Tests (a backup that was never restored is not a backup)

| Drill | Where | Proves |
| --- | --- | --- |
| `scripts/pitr-drill.sh` | CI, every push (S3 emulator) | archive with public key -> base backup -> write after the backup -> server destroyed -> restore with private key + WAL replay -> both rows present |
| `scripts/restore-drill.sh` | CI, every push (local stack dump) | dump restores into an empty PostgreSQL 17; sanity queries (migrations, settings, catalog, orders, audit hash chain) |
| Weekly "Restore drill" workflow | GitHub Actions, Monday 04:00 UTC | the newest **production** dump and the newest production WAL-G backup both restore and pass the sanity queries; dump not older than 26 h; result reported to a Better Stack heartbeat |

## Restore procedures

Always: maintenance mode first (admin -> Flagi -> `maintenance.mode`), work on a copy, rehearse,
then switch. Details and the Stripe reconciliation after a restore: `restore-from-backup.md`.

1. **Point-in-time (preferred)**: a new PostgreSQL container from the production image with
   `WALG_PGP_KEY` (private key content) set; `wal-g backup-fetch $PGDATA LATEST`;
   `restore_command = 'wal-g wal-fetch %f %p'` and, for a moment before an incident,
   `recovery_target_time = '2026-11-28 10:41:00+01'`; `touch recovery.signal`; start; check;
   promote. `scripts/walg-restore-drill.sh` is the tested script for exactly this.
2. **From the nightly dump** (WAL-G unavailable): decrypt with age, `pg_restore` into a fresh
   database (runbook steps 3-6 in `restore-from-backup.md`). Loses up to 24 h: replay Stripe
   webhooks afterwards.
3. **Media**: `rclone copy b2:<bucket>/media r2media:3dmini-media` (objects are immutable, keys
   unchanged, so database rows stay valid).

## Monitoring and what to do on an alert

| Alert (Better Stack) | Meaning | First action |
| --- | --- | --- |
| `3dmini nightly backup` failed / missing | a step of `backup.sh` failed or cron did not run | `tail -50 /var/log/3dmini/backup.log` on the VPS; run `bash /opt/3dmini/backup.sh` again |
| `3dmini weekly restore drill` failed / missing | a backup does not restore or is too old | open the workflow run; treat as an incident until a drill passes |
| WAL archiving (PostgreSQL log `archive command failed`) | R2 unreachable or token revoked | `docker compose logs postgres`; fix `env/walg.env`; segments wait on disk meanwhile |

## Cost

R2: storage within the free 10 GB for a long time (brotli-compressed WAL, nightly base backup,
dumps); one PUT per WAL segment (<= 288 per day when idle) stays far below the free
operations quota. B2: free 10 GB. No egress fees for restores from R2.
