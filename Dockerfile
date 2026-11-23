# syntax=docker/dockerfile:1.7
# One multi-stage build for every deployable (ADR-0022). Targets: migrate, api, worker, web, admin.
# The same images run locally (compose.yaml) and in production (pushed to GHCR by CI).

ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1 \
    DO_NOT_TRACK=1 \
    CI=true
RUN corepack enable
WORKDIR /repo

# Dependencies are fetched from the lockfile only, so this layer is cached until it changes.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch --frozen-lockfile

FROM deps AS build
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm turbo run build --env-mode=loose
# Production-only node_modules per Node service (workspace packages are copied with their dist).
RUN pnpm --filter @3dmini/db deploy --prod --legacy /out/db \
 && pnpm --filter @3dmini/api deploy --prod --legacy /out/api \
 && pnpm --filter @3dmini/worker deploy --prod --legacy /out/worker

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apk add --no-cache tini \
 && mkdir -p /data/media && chown node:node /data/media
ENTRYPOINT ["/sbin/tini", "--"]

FROM runtime AS migrate
COPY --from=build --chown=node:node /out/db ./
USER node
CMD ["node", "dist/cli/setup.js"]

FROM runtime AS api
COPY --from=build --chown=node:node /out/api ./
USER node
ENV PORT=4000
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/v1/health/ready || exit 1
CMD ["node", "--import", "@3dmini/observability/otel", "dist/main.js"]

FROM runtime AS worker
COPY --from=build --chown=node:node /out/worker ./
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --retries=3 \
  CMD find /tmp/worker-alive -mmin -2 | grep -q . || exit 1
CMD ["node", "--import", "@3dmini/observability/otel", "dist/main.js"]

FROM runtime AS web
ENV PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "apps/web/server.js"]

FROM runtime AS admin
ENV PORT=3001 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /repo/apps/admin/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/admin/.next/static ./apps/admin/.next/static
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3001/healthz || exit 1
CMD ["node", "apps/admin/server.js"]
