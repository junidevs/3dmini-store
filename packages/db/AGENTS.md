# packages/db

- Schema per bounded context in `src/schema/<context>.ts`; Drizzle `casing: 'snake_case'`.
- After a schema change: `pnpm db:generate` -> review the SQL -> commit. Applied migrations in
  `drizzle/` are immutable (lefthook blocks edits). Use expand/contract for breaking changes.
- Custom SQL (triggers, functions): `pnpm --filter @3dmini/db exec drizzle-kit generate --custom`.
- Money columns: `bigint({ mode: 'number' })` minor units + `char(3)` currency, with CHECKs.
- Seeds (`src/seed.ts`) are idempotent and mark content `is_placeholder = true`.
- `src/db.int.test.ts` holds the invariant tests (overselling, audit chain, NOTIFY).
