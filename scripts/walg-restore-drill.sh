#!/usr/bin/env bash
# Weekly production WAL-G drill (ADR-0017, ADR-0031; .github/workflows/restore-drill.yml):
# newest base backup from R2 + WAL replay into a throwaway PostgreSQL, then the same sanity
# queries as the dump drill (the restored database is dumped and fed to restore-drill.sh).
# Env: WALG_S3_PREFIX, AWS_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (read-only token),
#      WALG_PGP_PRIVATE_KEY (armored private key), PITR_IMAGE (postgres + WAL-G image).
set -euo pipefail
export MSYS_NO_PATHCONV=1
: "${WALG_S3_PREFIX:?}" "${AWS_ENDPOINT:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
: "${WALG_PGP_PRIVATE_KEY:?}" "${PITR_IMAGE:?}"

NAME="walg-drill-$$"
DUMP="$(mktemp -t walg-drill-XXXX.dump)"
cleanup() {
  docker rm -f "${NAME}" >/dev/null 2>&1 || true
  rm -f "${DUMP}"
}
trap cleanup EXIT
# The private key goes in as WALG_PGP_KEY (content): it is never written to the runner's disk.
export WALG_PGP_KEY="${WALG_PGP_PRIVATE_KEY}"
export AWS_REGION="${AWS_REGION:-auto}"

started=$(date +%s)
docker run -d --name "${NAME}" \
  -e WALG_S3_PREFIX -e AWS_ENDPOINT -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_REGION \
  -e AWS_S3_FORCE_PATH_STYLE=true -e WALG_PGP_KEY -e WALG_DOWNLOAD_FILE_RETRIES=2 \
  -e POSTGRES_PASSWORD=drill -e POSTGRES_USER=app -e POSTGRES_DB=app \
  --entrypoint bash "${PITR_IMAGE}" -c '
    set -e
    gosu postgres wal-g backup-list 2>/dev/null | tail -n 1
    mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
    gosu postgres wal-g backup-fetch "$PGDATA" LATEST
    echo "restore_command = '"'"'wal-g wal-fetch %f %p'"'"'" >> "$PGDATA/postgresql.auto.conf"
    gosu postgres touch "$PGDATA/recovery.signal"
    exec docker-entrypoint.sh postgres' >/dev/null

for _ in $(seq 1 600); do
  if docker exec "${NAME}" pg_isready -U app -d app >/dev/null 2>&1 &&
    [ "$(docker exec "${NAME}" psql -U app -d app -tAc 'select pg_is_in_recovery()')" = "f" ]; then
    break
  fi
  docker ps -q -f "name=${NAME}" | grep -q . || {
    docker logs "${NAME}" | tail -30
    exit 1
  }
  sleep 2
done
echo "WAL-G restore + replay took $(($(date +%s) - started)) s (RTO target 2 h)"
latest="$(docker exec "${NAME}" psql -U app -d app -tAc "select coalesce(max(at)::text,'none') from audit_logs")"
echo "info latest audit entry after replay: ${latest}"

docker exec "${NAME}" pg_dump -U app -d app --format=custom --no-owner > "${DUMP}"
bash "$(dirname "$0")/restore-drill.sh" "${DUMP}"
