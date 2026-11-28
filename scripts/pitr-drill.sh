#!/usr/bin/env bash
# Point-in-time recovery drill (ADR-0017, ADR-0031). Proves the WAL-G setup of
# infra/deploy/compose.prod.yaml end to end, locally or in CI, against an S3-compatible emulator:
#   1. a primary PostgreSQL archives WAL with WAL-G (PGP: the server only has the PUBLIC key);
#   2. base backup, then more writes AFTER the backup (only the WAL archive has them);
#   3. the primary is destroyed;
#   4. a new server restores the base backup with the PRIVATE key and replays the archive;
#   5. both the pre- and post-backup rows must be there (RPO = WAL archive, not the nightly dump).
# Usage: bash scripts/pitr-drill.sh   (needs Docker; builds the `postgres` image target)
set -euo pipefail
# Git Bash on Windows rewrites /paths in arguments; Docker needs them verbatim.
export MSYS_NO_PATHCONV=1

ID="pitr-$$"
NET="${ID}-net"
TMP="$(mktemp -d)"
IMAGE="${PITR_IMAGE:-3dmini/postgres:local}"
cleanup() {
  docker rm -f "${ID}-s3" "${ID}-primary" "${ID}-restore" >/dev/null 2>&1 || true
  docker network rm "${NET}" >/dev/null 2>&1 || true
  docker volume rm "${ID}-keys" >/dev/null 2>&1 || true
  rm -rf "${TMP}"
}
trap cleanup EXIT

say() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }
started=$(date +%s)

if [ -z "${PITR_IMAGE:-}" ]; then
  say "build ${IMAGE}"
  docker build -q --target postgres -t "${IMAGE}" . >/dev/null
fi
docker network create "${NET}" >/dev/null
docker volume create "${ID}-keys" >/dev/null

say "S3 emulator (stands in for Cloudflare R2)"
docker run -d --name "${ID}-s3" --network "${NET}" \
  -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=backups adobe/s3mock:5.2.3 >/dev/null

say "PGP key pair (public -> server, private -> restore only)"
docker run --rm -v "${ID}-keys:/keys" --entrypoint sh "${IMAGE}" -c '
  set -e
  export GNUPGHOME=$(mktemp -d)
  gpg --batch --quiet --passphrase "" --quick-gen-key "pitr drill <drill@example.invalid>" rsa3072 encr never
  gpg --batch --quiet --armor --export > /keys/public.asc
  gpg --batch --quiet --armor --pinentry-mode loopback --passphrase "" --export-secret-keys > /keys/private.asc
  chmod 644 /keys/*.asc'

# Same variable names as infra/deploy/env/walg.env.example.
WALG_ENV=(
  -e WALG_S3_PREFIX=s3://backups/wal-g
  -e AWS_ENDPOINT="http://${ID}-s3:9090"
  -e AWS_REGION=us-east-1
  -e AWS_S3_FORCE_PATH_STYLE=true
  -e AWS_ACCESS_KEY_ID=drill-access-key
  -e AWS_SECRET_ACCESS_KEY=drill-secret-key
  -e WALG_COMPRESSION_METHOD=brotli
  -e PGHOST=/var/run/postgresql
  -e PGUSER=app
  -e PGDATABASE=app
)

wait_ready() {
  for _ in $(seq 1 90); do
    docker exec "$1" pg_isready -U app -d app >/dev/null 2>&1 && return 0
    sleep 1
  done
  docker logs "$1" | tail -30
  return 1
}
q() { docker exec "$1" psql -U app -d app -tAc "$2"; }

say "primary with continuous archiving (compose.prod.yaml settings)"
docker run -d --name "${ID}-primary" --network "${NET}" "${WALG_ENV[@]}" \
  -e WALG_PGP_KEY_PATH=/keys/public.asc \
  -e POSTGRES_USER=app -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=app \
  -v "${ID}-keys:/keys:ro" "${IMAGE}" \
  postgres -c wal_level=replica -c archive_mode=on -c archive_timeout=60 \
  -c 'archive_command=wal-g wal-push %p' >/dev/null
wait_ready "${ID}-primary"
q "${ID}-primary" "create table drill(id int primary key, note text); insert into drill values (1, 'before base backup');" >/dev/null

say "base backup (nightly job: backup.sh)"
docker exec -u postgres "${ID}-primary" sh -c 'wal-g backup-push "$PGDATA"' 2>&1 | tail -1

q "${ID}-primary" "insert into drill values (2, 'after base backup');" >/dev/null
wal="$(q "${ID}-primary" "select pg_walfile_name(pg_switch_wal())")"
for _ in $(seq 1 60); do
  archived="$(q "${ID}-primary" "select coalesce(last_archived_wal, '') from pg_stat_archiver")"
  [ "${archived}" \> "${wal}" ] || [ "${archived}" = "${wal}" ] && break
  sleep 1
done
failed="$(q "${ID}-primary" "select failed_count from pg_stat_archiver")"
[ "${failed}" = "0" ] || { say "FAIL archive_command failed ${failed} times"; docker logs "${ID}-primary" | grep -i wal-g | tail -5; exit 1; }
say "archived up to ${archived}; destroying the primary"
docker rm -f "${ID}-primary" >/dev/null

say "restore on a new server (private key, backup-fetch + WAL replay)"
docker run -d --name "${ID}-restore" --network "${NET}" "${WALG_ENV[@]}" \
  -e WALG_PGP_KEY_PATH=/keys/private.asc \
  -e POSTGRES_USER=app -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=app \
  -v "${ID}-keys:/keys:ro" --entrypoint bash "${IMAGE}" -c '
    set -e
    mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
    gosu postgres wal-g backup-fetch "$PGDATA" LATEST
    echo "restore_command = '"'"'wal-g wal-fetch %f %p'"'"'" >> "$PGDATA/postgresql.auto.conf"
    gosu postgres touch "$PGDATA/recovery.signal"
    exec docker-entrypoint.sh postgres' >/dev/null
wait_ready "${ID}-restore"
for _ in $(seq 1 60); do
  [ "$(q "${ID}-restore" "select pg_is_in_recovery()")" = "f" ] && break
  sleep 1
done

rows="$(q "${ID}-restore" "select string_agg(id::text, ',' order by id) from drill")"
if [ "${rows}" = "1,2" ]; then
  say "ok   rows before and after the base backup restored (${rows})"
else
  say "FAIL restored rows: '${rows}' (expected 1,2)"
  docker logs "${ID}-restore" | tail -20
  exit 1
fi
say "ok   point-in-time recovery drill passed in $(( $(date +%s) - started )) s"
