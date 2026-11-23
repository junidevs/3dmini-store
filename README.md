# 3dmini-store

Shop platform for 3D-printed resin miniatures: Next.js storefront and admin, NestJS API and
worker, PostgreSQL, all in one Docker Compose stack.

## Quick start (one command)

Requirements: Docker Desktop (or Docker Engine with Compose v2).

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Storefront | http://localhost:3000 (English: http://localhost:3000/en) |
| Admin | http://localhost:3001 |
| API | http://localhost:4000/v1/health/ready |
| Mailpit (local inbox) | http://localhost:58025 |
| PostgreSQL | `postgres://app:app@localhost:55432/app` |

The `migrate` service applies migrations and seeds a demo store (4 categories, 10 products,
placeholder images, PL/EN lorem ipsum) before the apps start. No external accounts or keys are
needed locally. Ports can be changed in a `.env` file (see `.env.example`).

Check everything works: `bash scripts/smoke.sh`, then a full purchase: `node scripts/e2e-flow.mjs`
(67 steps), browser tests with accessibility checks: `pnpm test:e2e --project=chromium` (first
`pnpm exec playwright install chromium`), rate-limit drill: `node scripts/cost-drill.mjs`,
backup restore drill: `bash scripts/restore-drill.sh`. Reset the database: `docker compose down -v`.

## Development

```bash
corepack enable
pnpm install
pnpm verify:quick          # lint + typecheck + unit tests
pnpm test:integration      # PostgreSQL via Testcontainers (needs Docker)
```

More: [docs/setup/local-dev.md](docs/setup/local-dev.md). Architecture and decisions:
[docs/README.md](docs/README.md). Agent instructions: [AGENTS.md](AGENTS.md).
