---
name: testing-strategy
description: 'Which tests to write and how to run them. Use when adding tests, fixing a failing check or verifying a change before a commit.'
---

# testing-strategy

- Write the invariant test first (no overselling, idempotent consumers, server-side prices).
- Unit, lint, types and module boundaries: `pnpm verify:quick`.
- Integration (PostgreSQL and an S3 emulator in Docker): `pnpm test:integration`.
- Stack: `docker compose up --build`, `bash scripts/smoke.sh`, `node scripts/e2e-flow.mjs`,
  `pnpm test:e2e --project=chromium` (Playwright, axe, 3D budget), `node scripts/cost-drill.mjs`.
- Backups: `bash scripts/restore-drill.sh`, `bash scripts/pitr-drill.sh`. Load: `load/k6-drop.js`.
- Tests may use only data from the seed (`packages/db/src/seed.ts`), never products that exist in
  one developer's database. Record MSW fixtures (`pnpm mocks:record`) from a fresh database.
- A missing precondition must fail the test, not skip it: a silent skip looks like a pass. Prove
  that a regression test fails on the old bug before you rely on it.
