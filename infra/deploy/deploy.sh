#!/usr/bin/env bash
# Runs ON THE VPS (called by .github/workflows/deploy.yml over SSH through Cloudflare Tunnel).
#   deploy.sh <image-tag> [service=sha256:<digest> ...]
# 1. pull, then refuse images whose digest differs from the attested digest deploy.yml verified;
# 2. migrate (expand/contract, so the running version keeps working);
# 3. rolling replacement of api, web, admin: start the new container next to the old one, wait
#    for its health check, then stop the old one (no gap; Docker DNS serves both meanwhile);
#    worker is recreated (background jobs tolerate a short pause); postgres and cloudflared are
#    recreated only when their own configuration changed (never on a plain app deploy);
# 4. end-to-end health check; automatic rollback to the previous tag on any failure.
set -euo pipefail

TAG=${1:?usage: deploy.sh <image-tag> [service=sha256:digest ...]}
shift
EXPECTED=("$@")
cd "${DEPLOY_DIR:-/opt/3dmini}"
COMPOSE=(docker compose -f compose.prod.yaml --env-file deploy.env)
PREVIOUS=$(cat .current-tag 2>/dev/null || true)
ROLLING=(api web admin)
# shellcheck disable=SC1091
source deploy.env
PREFIX="${GHCR_IMAGE_PREFIX:-ghcr.io/${GHCR_OWNER:?set GHCR_OWNER in deploy.env}/3dmini}"

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }

verify_digests() {
  local pair svc want got
  for pair in "${EXPECTED[@]}"; do
    svc=${pair%%=*}
    want=${pair#*=}
    got=$(docker image inspect --format '{{join .RepoDigests " "}}' "${PREFIX}-${svc}:${TAG}")
    if [[ " ${got} " != *"@${want} "* ]]; then
      log "digest mismatch for ${svc}: expected ${want}, have ${got}"
      return 1
    fi
  done
  [ "${#EXPECTED[@]}" -eq 0 ] && log "warning: no attested digests passed (manual run?)"
  return 0
}

health_of() {
  docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$1"
}

wait_healthy() {
  local id=$1 state=""
  for _ in $(seq 1 60); do
    state=$(health_of "${id}")
    case "${state}" in
      healthy) return 0 ;;
      unhealthy | exited | dead) break ;;
    esac
    sleep 3
  done
  log "container ${id:0:12} is ${state}"
  # Application logs stay on the server: this output goes to the (public) Actions log.
  docker logs --tail 200 "${id}" > "last-failed-${id:0:12}.log" 2>&1 || true
  return 1
}

# Start-first replacement of one service (the technique of docker-rollout).
rollout() {
  local svc=$1 old new id
  old=$("${COMPOSE[@]}" ps -q "${svc}")
  if [ -z "${old}" ]; then
    "${COMPOSE[@]}" up -d --no-deps "${svc}"
    wait_healthy "$("${COMPOSE[@]}" ps -q "${svc}" | head -n 1)"
    return
  fi
  local count
  count=$(printf '%s\n' "${old}" | wc -l)
  "${COMPOSE[@]}" up -d --no-deps --no-recreate --scale "${svc}=$((count + 1))" "${svc}"
  new=$("${COMPOSE[@]}" ps -q "${svc}" | grep -vxF "${old}" | head -n 1)
  if [ -z "${new}" ] || ! wait_healthy "${new}"; then
    log "${svc}: new container unhealthy, keeping the running one"
    [ -n "${new}" ] && docker rm -f "${new}" >/dev/null
    return 1
  fi
  for id in ${old}; do
    docker stop -t 30 "${id}" >/dev/null
    docker rm "${id}" >/dev/null
  done
  log "${svc}: switched to ${IMAGE_TAG}"
}

healthy() {
  for _ in $(seq 1 40); do
    if "${COMPOSE[@]}" exec -T api wget -qO- http://127.0.0.1:4000/v1/health/ready >/dev/null 2>&1 &&
      "${COMPOSE[@]}" exec -T web wget -qO- http://127.0.0.1:3000/healthz >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  return 1
}

release() {
  export IMAGE_TAG=$1
  # Database and tunnel: recreated only if their configuration changed (compose compares it).
  "${COMPOSE[@]}" up -d --no-deps postgres cloudflared
  for svc in "${ROLLING[@]}"; do rollout "${svc}" || return 1; done
  "${COMPOSE[@]}" up -d --no-deps worker
  healthy
}

log "deploying ${TAG} (previous: ${PREVIOUS:-none})"
export IMAGE_TAG=${TAG}
"${COMPOSE[@]}" --profile migrate pull --quiet migrate api worker web admin
verify_digests
"${COMPOSE[@]}" --profile migrate run --rm migrate

if release "${TAG}"; then
  echo "${TAG}" > .current-tag
  docker image prune -f >/dev/null
  log "deploy OK"
  exit 0
fi

log "deploy of ${TAG} failed"
if [ -n "${PREVIOUS}" ]; then
  log "rolling back to ${PREVIOUS}"
  if release "${PREVIOUS}"; then log "rollback OK"; else
    log "rollback health check failed - run docs/runbooks/rollback.md"
  fi
fi
exit 1
