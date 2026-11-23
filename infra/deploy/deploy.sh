#!/usr/bin/env bash
# Runs ON THE VPS (called by .github/workflows/deploy.yml over SSH through Cloudflare Tunnel).
#   deploy.sh <image-tag>
# Pull -> migrate (expand/contract, so the previous image keeps working) -> start -> health
# check -> automatic rollback to the previous tag on failure (MASTER_PROMPT <infrastructure>).
set -euo pipefail

TAG=${1:?usage: deploy.sh <image-tag>}
cd "${DEPLOY_DIR:-/opt/3dmini}"
COMPOSE=(docker compose -f compose.prod.yaml --env-file deploy.env)
PREVIOUS=$(cat .current-tag 2>/dev/null || true)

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

echo "Deploying $TAG (previous: ${PREVIOUS:-none})"
export IMAGE_TAG=$TAG
"${COMPOSE[@]}" pull
"${COMPOSE[@]}" --profile migrate run --rm migrate
"${COMPOSE[@]}" up -d --remove-orphans

if healthy; then
  echo "$TAG" > .current-tag
  docker image prune -f >/dev/null
  echo "Deploy OK"
  exit 0
fi

echo "Health check failed for $TAG"
if [[ -n "$PREVIOUS" ]]; then
  echo "Rolling back to $PREVIOUS"
  export IMAGE_TAG=$PREVIOUS
  "${COMPOSE[@]}" up -d --remove-orphans
  healthy && echo "Rollback OK" || echo "Rollback health check failed - run docs/runbooks/rollback.md"
fi
exit 1
