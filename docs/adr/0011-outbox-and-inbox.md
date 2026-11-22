# ADR-0011: Transactional outbox and idempotent consumers

- Status: Accepted (relay skeleton in Phase 2, used from S4)
- Date: 2026-11-23

## Decision
- Modules publish domain events by inserting into `outbox_events` in the business transaction.
  Event payloads are Zod schemas in `packages/contracts/src/events`.
- The worker relay claims batches with `FOR UPDATE SKIP LOCKED`, sends each event to its
  subscribers as pg-boss jobs and sets `published_at`. Failures retry with exponential backoff;
  after the attempt limit the row is marked `dead` and an alert fires.
- Consumers are idempotent through `inbox_events(consumer, event_id)` (primary key) inserted in
  the consumer's transaction.
- A module never writes another module's tables; cross-module side effects go through events.

## Consequences
Outbox lag (age of the oldest unpublished event) is an SLO metric (< 30 s). Event catalog:
`docs/events/catalog.md`.
