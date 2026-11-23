# Local development

## Option A - everything in Docker (one command)

```bash
docker compose up --build
```

Starts `postgres`, `migrate` (migrations + idempotent demo seed, then exits), `api`, `worker`,
`web`, `admin` and `mailpit` (ADR-0022). Apps start only after `migrate` succeeded.

| Service | URL |
| --- | --- |
| Storefront | http://localhost:3000 |
| Admin | http://localhost:3001 |
| API | http://localhost:4000/v1 |
| Mailpit | http://localhost:58025 |
| PostgreSQL | localhost:55432 (user/password/db: `app`) |

Host ports avoid the usual 5432/8025 so the stack can run next to other projects; change them
in `.env` (copy `.env.example`). `bash scripts/smoke.sh` checks every service end to end; `node scripts/e2e-flow.mjs` runs a
full purchase (cart, checkout, payment simulator, fulfilment, withdrawal, refund, e-mails).
`docker compose down -v` deletes the database volume (the next start seeds it again).

## Option B - hot reload on the host

Requirements: Node 24 (`.nvmrc`), Corepack, Docker.

```bash
corepack enable
pnpm install                       # also installs git hooks (lefthook)
docker compose up -d postgres mailpit
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/admin/.env.example apps/admin/.env.local
DATABASE_URL=postgres://app:app@localhost:55432/app pnpm db:migrate
DATABASE_URL=postgres://app:app@localhost:55432/app pnpm db:seed
pnpm build --filter=./packages/*   # workspace packages are consumed from dist
pnpm dev
```

The api and worker `dev` scripts run the compiled output with `node --watch`; run
`pnpm --filter @3dmini/api exec tsc -p tsconfig.build.json --watch` in a second terminal to
recompile on save. (A faster SWC-based dev loop is a follow-up in PLAN.md.)

## Option C - storefront without a backend (MSW mocks)

```bash
pnpm install
pnpm dev:mock                      # http://localhost:3000, no Postgres/api/worker needed
```

`API_MOCKING=1` makes `apps/web/src/instrumentation.ts` start the MSW handlers from
`packages/mocks` (ADR-0028): catalog, pages and search come from fixtures recorded from a real
stack; cart, coupon (`MOCK10`), checkout and order pages are simulated with the real pricing
engine and the real problem codes. Force a failure mode with a cookie in the browser devtools:
`document.cookie = 'mock-scenario=server-error'` (`slow`, `offline`, `rate-limited`,
`maintenance`, `out-of-stock`; clear it to go back). The admin needs the real api.

Re-record the fixtures after changing public DTOs (needs the Docker stack; places one COD
order in the local database):

```bash
pnpm mocks:record && pnpm --filter @3dmini/mocks test
```

Component tests (`apps/web/src/**/*.test.tsx`, Vitest + jsdom + Testing Library) use the same
handlers through `startMockServer` and run in `pnpm verify:quick`.

## Quality gates

| Command | What |
| --- | --- |
| `pnpm verify:quick` | lint (type-aware ESLint), typecheck, unit tests |
| `pnpm test:integration` | PostgreSQL 17 via Testcontainers (needs Docker) |
| `pnpm format` | Prettier (Markdown and `docs/` are excluded on purpose) |
| `pnpm openapi` | regenerate `docs/api/openapi.json` from Zod (CI fails if stale) |

Git hooks (lefthook): commitlint on `commit-msg`; Prettier check, env-file block and
applied-migration guard on `pre-commit`; `pnpm verify:quick` on `pre-push`.

## Adding dependencies

Every new dependency needs a one-line justification in the PR. pnpm refuses releases younger
than 3 days (`minimumReleaseAge`); `node scripts/pin-mature.mjs` pins each dependency to the
newest version that is old enough. Install scripts are blocked unless allowlisted in
`pnpm-workspace.yaml` (`onlyBuiltDependencies`).
