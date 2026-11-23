#!/usr/bin/env bash
# Nightly encrypted logical backup (ADR-0017). Runs on the VPS from cron (cloud-init):
#   pg_dump (custom format) -> age (public key only on the server) -> R2 + Backblaze B2 (rclone).
# Write-only credentials: the rclone remotes use keys that can upload but not delete.
# Env (/opt/3dmini/env/backup.env): AGE_RECIPIENT, RCLONE_R2_REMOTE, RCLONE_B2_REMOTE.
set -euo pipefail

cd /opt/3dmini
# shellcheck disable=SC1091
source env/backup.env
: "${AGE_RECIPIENT:?set AGE_RECIPIENT (age public key)}"
: "${RCLONE_R2_REMOTE:?set RCLONE_R2_REMOTE, e.g. r2:3dmini-backups}"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="/opt/3dmini/backups/db-${stamp}.dump.age"
mkdir -p /opt/3dmini/backups

docker compose -f compose.prod.yaml exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner' \
  | age -r "${AGE_RECIPIENT}" -o "${out}"

size="$(stat -c %s "${out}")"
if [ "${size}" -lt 1024 ]; then
  echo "backup too small (${size} bytes) - refusing to upload" >&2
  exit 1
fi

rclone copyto "${out}" "${RCLONE_R2_REMOTE}/db/db-${stamp}.dump.age"
if [ -n "${RCLONE_B2_REMOTE:-}" ]; then
  rclone copyto "${out}" "${RCLONE_B2_REMOTE}/db/db-${stamp}.dump.age"
fi
echo "${stamp}" > /opt/3dmini/backups/LATEST

# Keep 3 local copies; remote retention is a bucket lifecycle rule (35 days).
ls -1t /opt/3dmini/backups/db-*.dump.age | tail -n +4 | xargs -r rm -f
echo "backup ${stamp} ok (${size} bytes)"
