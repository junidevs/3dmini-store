#!/usr/bin/env bash
# End-to-end smoke test of the Docker stack (local and CI).
#   scripts/smoke.sh            # assumes `docker compose up -d --build` is already running
#   scripts/smoke.sh --up       # builds and starts the stack first
set -euo pipefail

WEB=${WEB_URL:-http://localhost:${WEB_PORT:-3000}}
ADMIN=${ADMIN_URL:-http://localhost:${ADMIN_PORT:-3001}}
API=${API_URL:-http://localhost:${API_PORT:-4000}}

if [[ "${1:-}" == "--up" ]]; then
  docker compose up -d --build
fi

echo "Waiting for services to become healthy..."
for i in $(seq 1 90); do
  unhealthy=$(docker compose ps --format '{{.Service}} {{.Health}}' | awk '$2 != "" && $2 != "healthy" {print $1}')
  migrate_state=$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}' | awk '$1 == "migrate" {print $2" "$3}')
  if [[ "$migrate_state" == exited\ [1-9]* ]]; then
    docker compose logs migrate
    echo "migrate failed"
    exit 1
  fi
  if [[ -z "$unhealthy" && "$migrate_state" == "exited 0" ]]; then break; fi
  if [[ $i -eq 90 ]]; then
    docker compose ps -a
    docker compose logs --tail 50
    echo "Timed out waiting for healthy services: $unhealthy"
    exit 1
  fi
  sleep 3
done

fail=0
check() { # url expected_status [grep_text]
  local body status
  body=$(mktemp)
  status=$(curl -s -o "$body" -w '%{http_code}' "$1")
  if [[ "$status" != "$2" ]] || { [[ -n "${3:-}" ]] && ! grep -q -- "$3" "$body"; }; then
    echo "FAIL $1 -> $status (expected $2${3:+, text \"$3\"})"
    fail=1
  else
    echo "ok   $1 -> $status"
  fi
  rm -f "$body"
}

check "$API/v1/health/ready" 200 '"status":"ok"'
check "$API/v1/products?locale=pl" 200 '"currency":"PLN"'
check "$API/v1/products?locale=pl&price=1" 400 'Invalid request'
check "$WEB/healthz" 200
check "$WEB/" 200 'Miniatury'
check "$WEB/en" 200 'Miniatures'
check "$WEB/kategoria/sredniowiecze" 200
check "$WEB/en/category/limited-drops" 200 '--color-bg:#0D0F1A'
check "$WEB/produkt/lucznik-z-dlugim-lukiem" 200 'Najniższa cena z 30 dni'
check "$WEB/produkt/does-not-exist" 404
check "$WEB/api/products?locale=en" 200 '"items"'
check "$WEB/api/admin/summary" 404
check "$ADMIN/" 200 'Lista startowa'
check "$ADMIN/products" 200
check "$ADMIN/settings" 200 'tax.regime'

csp=$(curl -s -D - -o /dev/null "$WEB/" | grep -i '^content-security-policy:' || true)
if [[ "$csp" == *"'nonce-"* && "$csp" == *"frame-ancestors 'none'"* ]]; then
  echo "ok   CSP with nonce on storefront"
else
  echo "FAIL CSP header missing or without nonce"
  fail=1
fi

exit $fail
