# ADR-0022: Local development - one-command Docker Compose

- Status: Accepted
- Date: 2026-11-23

## Context
The owner requires one command that starts the whole stack with seed data.

## Decision
`docker compose up --build` (also `pnpm stack:up`) starts:

| Service | Purpose | Host port |
| --- | --- | --- |
| `postgres` | PostgreSQL 17 | 55432 |
| `migrate` | one-shot: Drizzle migrations + idempotent demo seed | - |
| `api` | NestJS API `/v1` | 4000 |
| `worker` | pg-boss consumers, outbox relay, schedules | - |
| `web` | storefront, Next.js (rewrites `/api/*` to the api) | 3000 |
| `admin` | admin, Next.js | 3001 |
| `mailpit` | local SMTP inbox for the EmailPort fake | 58025 (UI), 51025 (SMTP) |

`api`, `worker`, `web` and `admin` start only after `migrate` finished successfully
(`depends_on: condition: service_completed_successfully`). The same multi-stage Dockerfile
builds the production images pushed to GHCR. Hot-reload development (`pnpm dev`) runs the apps
on the host against the Compose `postgres` and `mailpit`.

## Consequences
External services (Stripe, Furgonetka, Fakturownia, Brevo, R2) use fake adapters locally, so the
stack runs without any keys.
