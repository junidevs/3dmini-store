# Runbook: stuck jobs and outbox lag

Symptoms: no e-mails, invoices missing, outbox lag > 30 s, worker heartbeat stale.

1. `docker compose -f compose.prod.yaml logs --tail 200 worker` - look for pool or connection
   errors.
2. Outbox backlog: `select status, count(*) from outbox_events group by 1;`
   Growing `attempts` on `pending` rows = the relay cannot publish; `failed` = dead-lettered
   after `OUTBOX_MAX_ATTEMPTS`.
3. pg-boss: `select name, state, count(*) from pgboss.job where state in ('active','retry','failed') group by 1, 2;`
   Many `active` jobs that never finish = a handler is blocked. Known cause (fixed in ADR-0025):
   a consumer opening a second pool connection inside its transaction. Restart the worker; jobs
   resume and consumers are idempotent (inbox table).
4. After the fix re-drive dead letters:
   `update outbox_events set status = 'pending', attempts = 0 where status = 'failed';`
   Consumers deduplicate by event id - nothing is sent twice.
5. Admin -> Harmonogram shows the last successful run of each scheduled job.
6. Confirm with `node scripts/e2e-flow.mjs` against staging: it fails when e-mails stop.
