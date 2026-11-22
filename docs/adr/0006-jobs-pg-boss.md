# ADR-0006: Background jobs on PostgreSQL (pg-boss), no Redis in P0

- Status: Accepted
- Date: 2026-11-23

## Decision
pg-boss 12.x in the same PostgreSQL database (schema `pgboss`). Jobs that belong to a business
change are inserted in the same transaction as that change, so there is no dual write. The
worker process owns all consumers and cron schedules.

## Why not Redis + BullMQ
A second stateful service, a second backup story and a dual-write gap. Expected load (about 50k
sessions/month, drops x20 for 10 minutes) is far below what PostgreSQL queues handle.

## Revisit when
Job latency p95 > 5 s under drop load, or queue tables cause measurable vacuum pressure. A new
ADR must show the numbers before Redis is added.
