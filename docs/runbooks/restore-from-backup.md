# Runbook: restore from backup

Targets (ADR-0017, ADR-0031): RPO <= 5 min with WAL-G (24 h if only the nightly dump is
usable), RTO <= 2 h. The whole backup process is described in `backups.md`. Backups: `infra/deploy/backup.sh` (cron 02:30 Europe/Warsaw, installed by
cloud-init) -> `pg_dump -Fc` -> `age` -> R2 (+ Backblaze B2 copy). The private age key is **not**
on the server: it lives in the owner's password manager and in the GitHub secret
`AGE_SECRET_KEY` used by the restore drill.

## Weekly drill (automatic)

`.github/workflows/restore-drill.yml` downloads the newest dump, decrypts it and runs
`scripts/restore-drill.sh <dump>`: restore into a throwaway PostgreSQL 17 container, then sanity
queries (migrations, settings, catalog, orders, audit hash chain). A failed drill fails the
workflow. Locally (dumps the running Docker stack first): `bash scripts/restore-drill.sh`.
CI runs the same drill on every push against the freshly seeded stack.

## Real restore, point in time (WAL-G, preferred)

1. Maintenance mode ON; stop api, worker, web, admin (step 2 below).
2. Start a restore server from the production image on a NEW volume, with `env/walg.env` and the
   private PGP key as `WALG_PGP_KEY` (from the password manager, only for the incident):
   `wal-g backup-fetch "$PGDATA" LATEST`, then in `postgresql.auto.conf`
   `restore_command = 'wal-g wal-fetch %f %p'` and, to stop just before the incident,
   `recovery_target_time = '<timestamp with zone>'` + `recovery_target_action = 'promote'`;
   `touch "$PGDATA/recovery.signal"`; start. `scripts/walg-restore-drill.sh` does the same.
3. Verify: `bash scripts/restore-drill.sh <dump of the restored server>` prints only `ok` lines.
4. Point `compose.prod.yaml` at the restored volume (or dump it and `pg_restore` into the
   production database as in the dump procedure), start everything, maintenance mode OFF.
5. Stripe gap after the target time: step 7 below.

## Real restore from the nightly dump

1. Freeze writes: admin -> Flagi -> `maintenance.mode` ON (checkout refuses new orders).
2. On the VPS: `cd /opt/3dmini && docker compose -f compose.prod.yaml stop api worker web admin`.
3. Fetch the dump with a read-only remote configured only for the incident:
   `rclone copy r2-read:3dmini-backups/db/<file>.dump.age .`
   Decrypt where the private key is: `age -d -i key.txt -o db.dump <file>.dump.age`.
4. Rehearse first: `bash scripts/restore-drill.sh db.dump` must print only `ok` lines.
5. Restore into production (drops the current database):
   - `docker compose -f compose.prod.yaml exec -T postgres sh -c "dropdb -U app --if-exists app && createdb -U app app"`
   - `docker compose -f compose.prod.yaml exec -T postgres pg_restore -U app -d app --no-owner < db.dump`
6. Start everything: `docker compose -f compose.prod.yaml up -d`; check `/api/health/ready`.
7. Close the gap since the dump: Stripe Dashboard -> payments after the dump time; resend
   their webhooks (`webhook-replay.md`). Replays are idempotent.
8. Maintenance mode OFF, incident note in `docs/runbooks/incidents/`, delete the decrypted
   dump and any key copy.
