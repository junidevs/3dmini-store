#!/usr/bin/env bash
# Restore drill (ADR-0017, MASTER_PROMPT <infrastructure_and_cost>): restores a pg_dump into a
# throwaway PostgreSQL container and runs sanity queries. Exit code != 0 = drill failed.
#   bash scripts/restore-drill.sh                 # dumps the local Docker stack, then restores
#   bash scripts/restore-drill.sh path/to.dump    # restores an existing (decrypted) dump
set -euo pipefail

DUMP="${1:-}"
NAME="restore-drill-$$"
PORT="${RESTORE_PORT:-55499}"
# The trap's last status becomes the script's exit code: it must always succeed.
cleanup() {
  docker rm -f "${NAME}" >/dev/null 2>&1 || true
  if [ -n "${TMP_DUMP:-}" ]; then rm -f "${TMP_DUMP}"; fi
}
trap cleanup EXIT

if [ -z "${DUMP}" ]; then
  TMP_DUMP="$(mktemp -t drill-XXXX.dump)"
  docker compose exec -T postgres pg_dump -U app -d app --format=custom --no-owner > "${TMP_DUMP}"
  DUMP="${TMP_DUMP}"
fi
[ -s "${DUMP}" ] || { echo "dump is empty: ${DUMP}" >&2; exit 1; }

started=$(date +%s)
docker run -d --name "${NAME}" -e POSTGRES_PASSWORD=drill -e POSTGRES_USER=app -e POSTGRES_DB=app \
  -p "127.0.0.1:${PORT}:5432" postgres:17-alpine >/dev/null
for _ in $(seq 1 60); do
  docker exec "${NAME}" pg_isready -U app -d app >/dev/null 2>&1 && break
  sleep 1
done
docker exec -i "${NAME}" pg_restore -U app -d app --no-owner --exit-on-error < "${DUMP}"

q() { docker exec "${NAME}" psql -U app -d app -tAc "$1"; }
fail=0
check() {
  local label="$1" sql="$2" min="$3"
  local v
  v="$(q "${sql}")"
  if [ "${v:-0}" -ge "${min}" ]; then echo "ok   ${label}: ${v}"; else echo "FAIL ${label}: ${v} (< ${min})"; fail=1; fi
}
check 'migrations applied' "select count(*) from drizzle.__drizzle_migrations" 5
check 'platform settings' "select count(*) from platform_settings" 10
check 'feature flags' "select count(*) from feature_flags" 1
check 'categories' "select count(*) from categories" 1
check 'products' "select count(*) from products" 1
check 'audit chain rows' "select count(*) from audit_logs" 1
latest="$(q "select coalesce(max(created_at)::text, 'none') from orders")"
echo "info latest order: ${latest}"
# Audit log hash chain must be intact after restore.
broken="$(q "select count(*) from (select prev_hash, lag(hash) over (order by id) as prev from audit_logs) x where prev is not null and prev_hash is distinct from prev")"
if [ "${broken:-0}" -gt 0 ]; then echo "FAIL audit hash chain broken (${broken})"; fail=1; else echo "ok   audit hash chain"; fi

echo "restore took $(( $(date +%s) - started )) s (RTO target 2 h)"
exit "${fail}"
