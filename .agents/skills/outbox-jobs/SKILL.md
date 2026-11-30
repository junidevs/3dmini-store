---
name: outbox-jobs
description: 'Transactional outbox, idempotent consumers and pg-boss schedules. Use when adding a domain event, a consumer, a scheduled job or any cross-module side effect.'
---

# outbox-jobs

- Publish with `publishEvent(tx, type, aggregateId, payload)` inside the business transaction.
- Consumers: `ConsumersService.subscribe(type, name, handler)`; inbox row per (consumer, event).
- A handler must use the `tx` it receives for every query (second pool connection = deadlock).
- Schedules: `SchedulesService` and `LaunchService.start()`; list them in
  `SCHEDULED_JOBS` (`apps/api/src/modules/admin/admin-launch.service.ts`) for the admin Harmonogram page.
- New event: add the Zod payload in `packages/contracts/src/events/index.ts` and a row in
  `docs/events/catalog.md`.
