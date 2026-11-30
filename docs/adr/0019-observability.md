# ADR-0019: Observability

- Status: Accepted
- Date: 2026-11-23

## Decision
OpenTelemetry Node SDK initialised before NestJS boots (`node --import ./dist/otel.js`), W3C
trace context propagated web -> api -> db -> job. Logs: pino JSON (nestjs-pino) with trace ids
and redaction of PII paths (email, phone, address, tokens, cookies, authorization). Export to
Better Stack over OTLP only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set; local dev logs to stdout.
Sampling: 10% of traces, 100% of errors. SLOs: API p95 < 300 ms, webhook lag < 60 s, outbox lag < 30 s. Health
endpoints: `/v1/health/live` (process) and `/v1/health/ready` (database reachable).
