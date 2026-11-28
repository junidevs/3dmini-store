#!/usr/bin/env bash
# Nightly backups (ADR-0017, ADR-0031). Runs ON THE VPS from cron (cloud-init), as `deploy`.
# Layers (docs/runbooks/backups.md):
#   1. WAL-G base backup -> R2 (WAL itself is archived continuously by PostgreSQL);
#   2. logical pg_dump (custom format) -> age (public key only) -> R2 + Backblaze B2;
#   3. media bucket R2 -> B2 with `rclone copy` (never deletes on the target);
#   4. heartbeat to Better Stack on success, `/fail` on any error (missed run = alert).
# Env (/opt/3dmini/env/backup.env): AGE_RECIPIENT, RCLONE_R2_REMOTE, RCLONE_B2_REMOTE,
# RCLONE_MEDIA_REMOTE, RCLONE_MEDIA_BACKUP_REMOTE, BACKUP_HEARTBEAT_URL.
set -euo pipefail
cd /opt/3dmini
# shellcheck disable=SC1091
source env/backup.env
: "${AGE_RECIPIENT:?set AGE_RECIPIENT (age public key)}"
: "${RCLONE_R2_REMOTE:?set RCLONE_R2_REMOTE, e.g. r2:3dmini-backups}"

# compose.prod.yaml requires IMAGE_TAG; cron has no deploy context, so use the running tag.
IMAGE_TAG="$(cat .current-tag)"
export IMAGE_TAG
COMPOSE=(docker compose -f compose.prod.yaml --env-file deploy.env)
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
step="start"

heartbeat() {
  [ -n "${BACKUP_HEARTBEAT_URL:-}" ] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null "${BACKUP_HEARTBEAT_URL}$1" || true
}
on_error() {
  echo "backup ${stamp} FAILED at step: ${step}" >&2
  heartbeat /fail
}
trap on_error ERR

# 1. Physical base backup (the anchor for point-in-time recovery with the WAL archive).
step="wal-g backup-push"
# shellcheck disable=SC2016 # $PGDATA expands inside the container
"${COMPOSE[@]}" exec -T -u postgres postgres sh -c 'wal-g backup-push "$PGDATA"'

# 2. Logical dump: independent of WAL-G, restorable into any PostgreSQL 17 (weekly drill).
step="pg_dump"
out="/opt/3dmini/backups/db-${stamp}.dump.age"
mkdir -p /opt/3dmini/backups
# shellcheck disable=SC2016 # variables expand inside the container
"${COMPOSE[@]}" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner' |
  age -r "${AGE_RECIPIENT}" -o "${out}"
size="$(stat -c %s "${out}")"
if [ "${size}" -lt 1024 ]; then
  echo "backup too small (${size} bytes) - refusing to upload" >&2
  false
fi
step="upload dump"
rclone copyto "${out}" "${RCLONE_R2_REMOTE}/db/db-${stamp}.dump.age"
if [ -n "${RCLONE_B2_REMOTE:-}" ]; then
  rclone copyto "${out}" "${RCLONE_B2_REMOTE}/db/db-${stamp}.dump.age"
fi
echo "${stamp}" > /opt/3dmini/backups/LATEST
# Keep 3 local copies; remote retention is a bucket lifecycle rule (35 days) + bucket lock.
find /opt/3dmini/backups -name 'db-*.dump.age' -printf '%T@ %p\n' | sort -rn | tail -n +4 |
  cut -d' ' -f2- | xargs -r rm -f

# 3. Media (product photos, optimised 3D models, private model sources): second provider.
if [ -n "${RCLONE_MEDIA_REMOTE:-}" ] && [ -n "${RCLONE_MEDIA_BACKUP_REMOTE:-}" ]; then
  step="media copy"
  # copy (not sync): objects deleted in the shop stay in the backup; B2 lifecycle prunes them.
  rclone copy --fast-list --transfers 4 --checkers 8 \
    "${RCLONE_MEDIA_REMOTE}" "${RCLONE_MEDIA_BACKUP_REMOTE}"
fi

trap - ERR
heartbeat ""
echo "backup ${stamp} ok (dump ${size} bytes)"
