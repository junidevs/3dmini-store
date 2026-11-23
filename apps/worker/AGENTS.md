# apps/worker

NestJS standalone context with pg-boss (schema `pgboss`).

- Outbox relay (`outbox-relay.service.ts`) claims rows with `FOR UPDATE SKIP LOCKED` and enqueues
  jobs in the same transaction (`fromDrizzle(tx, sql)`).
- Register event subscribers in `ConsumersService.subscribe()`; every handler runs inside a
  transaction guarded by `inbox_events` - keep handlers idempotent and side effects inside `tx`.
- New event types: add the payload schema to `packages/contracts/src/events` and the catalog
  `docs/events/catalog.md`.
