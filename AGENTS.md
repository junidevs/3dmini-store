# AGENTS.md

3dmini - e-commerce platform for 3D-printed resin miniatures (EU at launch, PL first).
Built by an AI coding agent with a human owner. Codename `3dmini`; brand name is `[TBD]`.

## Read first, at the start of every session

1. `docs/MASTER_PROMPT.md` - project inputs, rules, architecture, phases and STOP gates.
   Highest authority in this repository.
2. `docs/SPEC.md` - feature scope with priorities [P0] / [P1] / [P2].
3. `docs/PLAN.md` - current phase, slice status and the next step.

If any of these files is missing, stop and tell the owner instead of guessing.

## Golden rules

- Follow the phases and slices in `docs/PLAN.md`; one vertical slice per session, then STOP.
- Money: integer minor units + currency (`Money` in `packages/contracts`). Never floats. Prices
  and totals are computed on the server only (Semgrep rule `no-client-price-fields`).
- PostgreSQL is the only source of truth; jobs go through pg-boss in the same transaction;
  cross-module side effects go through the outbox (`outbox_events`), consumers are idempotent.
- A module never writes another module's tables. Business constants live in the settings
  registry (`packages/contracts/src/settings/registry.ts`), never hard-coded.
- Never invent secrets, keys or company data: unknown values are `[XXXXX]`.
- Verify before claiming: run the commands and report the results.
- Never edit an applied migration; add a new one (`pnpm db:generate`).
- Conventional Commits on every commit (`feat(scope): ...`), enforced by commitlint + lefthook.
- Before ending a session: update `docs/PLAN.md` and write decisions to `docs/adr/NNNN-*.md`.
- Talk to the owner in Polish. Code, comments and technical docs in English;
  `docs/admin-guide/` in Polish.
- `docs/MASTER_PROMPT.md` `<project_inputs>` is owner-editable only.

## Commands

| Task | Command |
| --- | --- |
| Whole stack in Docker (db, migrations + seed, api, worker, web, admin, mailpit) | `docker compose up --build` |
| Smoke test of the running stack | `bash scripts/smoke.sh` |
| End-to-end purchase flow (running stack) | `node scripts/e2e-flow.mjs` |
| Browser E2E + axe (running stack) | `pnpm test:e2e --project=chromium` |
| Cost-attack drill / restore drill | `node scripts/cost-drill.mjs` / `bash scripts/restore-drill.sh` |
| Drop load test (staging) | `k6 run load/k6-drop.js` |
| Install | `corepack enable && pnpm install` |
| Lint + typecheck + unit tests + module boundaries | `pnpm verify:quick` |
| Module boundaries only (table ownership ratchet) | `pnpm check:boundaries` |
| Point-in-time recovery drill (WAL-G, Docker) | `bash scripts/pitr-drill.sh` |
| Integration tests (needs Docker) | `pnpm test:integration` |
| Build everything | `pnpm build` |
| Storefront without backend (MSW mocks) | `pnpm dev:mock` |
| Re-record MSW fixtures from the running stack | `pnpm mocks:record` |
| Hot-reload dev (apps on host, db in Docker) | `docker compose up -d postgres mailpit && pnpm db:migrate && pnpm db:seed && pnpm dev` |
| New migration after schema change | `pnpm db:generate` |
| Regenerate OpenAPI from Zod | `pnpm openapi` |
| Pin new deps to versions >= 3 days old | `node scripts/pin-mature.mjs` |

## Architecture map

Modular monolith, Turborepo + pnpm, TypeScript 6 strict, Node 24 (ADR-0003).

| Path | What |
| --- | --- |
| `apps/web` | Storefront, Next.js 16 App Router (RSC), next-intl (pl default, `/en`), CSP nonce in `src/proxy.ts`, `/api/*` route handler proxy to the api |
| `apps/admin` | Admin, Next.js 16, behind Cloudflare Access (read-only in Phase 2) |
| `apps/api` | NestJS 12 on Fastify, `/v1`, Zod validation via Standard Schema, problem+json |
| `apps/worker` | NestJS standalone: pg-boss, outbox relay, consumers, schedules |
| `packages/contracts` | Zod schemas: Money, markets, settings registry, page blocks, DTOs, events |
| `packages/db` | Drizzle schema, SQL migrations (`drizzle/`), demo seed |
| `packages/ui` | Tailwind v4 tokens (`tokens.css`) + Radix-based components |
| `packages/blocks` | Server-driven page block renderers |
| `packages/mocks` | MSW handlers + fixtures recorded from the real api (component tests, `dev:mock`) |
| `packages/observability` | pino options with PII redaction, OpenTelemetry bootstrap |
| `packages/storage` | StoragePort: local filesystem and S3/R2 adapters (api + worker) |
| `infra/terraform` | GitHub, Cloudflare, Hetzner, monitoring (Better Stack) stacks (state in R2) |
| `infra/deploy` | Production compose + deploy script (run by `.github/workflows/deploy.yml`) |
| `docs/` | ADRs, architecture, security, design, setup, runbooks, admin guide |

Request path: browser -> Cloudflare -> Tunnel -> Next.js -> `/api/*` -> api (private network).

## Pointers

- Decisions: `docs/adr/` (0001-0031). Data model: `docs/architecture/erd.md`.
- Module ownership: `docs/architecture/modules.md`. Backups: `docs/runbooks/backups.md`.
- Threat model: `docs/security/threat-model.md`; pentest checklist, cost drill: `docs/security/`.
- Compliance register: `docs/compliance.md`. Runbooks: `docs/runbooks/`.
- Agent skills: `.agents/skills/` (linked to `.claude/skills`, `.cursor/skills`); subagents and
  commands in `.claude/`. Events: `docs/events/catalog.md`.
- Local setup: `docs/setup/local-dev.md`. Accounts: `docs/setup/accounts.md`.
- Deploy and first push: `docs/setup/deploy.md`.
- Nested guides: `apps/*/AGENTS.md`, `packages/db/AGENTS.md`.
