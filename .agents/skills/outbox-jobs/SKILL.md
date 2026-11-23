---
name: outbox-jobs
description: Transactional outbox, idempotent consumers, pg-boss schedules.
---

# outbox-jobs

- Publish with `publishEvent(tx, type, aggregateId, payload)` inside the business transaction.
- Consumers: `ConsumersService.subscribe(type, name, handler)`; inbox row per (consumer, event).
- A handler must use the `tx` it receives for every query (second pool connection = deadlock).
- Schedules: `SchedulesService` and `LaunchService.start()`; list them in
  `AdminLaunchService.SCHEDULED_JOBS` for the admin Harmonogram page.
- New event: add the Zod payload in `packages/contracts/src/events/index.ts` and a row in
  `docs/events/catalog.md`.
