---
name: observability
description: 'Logs, traces, health checks, uptime monitors and runbooks. Use when adding logging, a health check, an alert or a background job that can fail silently.'
---

# observability

- Logs: pino with PII redaction (`packages/observability`); pass objects, never string-build PII.
- Traces: OpenTelemetry starts before Nest and exports only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
- Health: `/v1/health/live`, `/v1/health/ready`, the worker heartbeat file; `bash scripts/smoke.sh`.
- Monitors and heartbeats are code: `infra/terraform/monitoring`. A job whose silence is the failure
  (backup, restore drill) needs a heartbeat, not only an error log.
- Every new alert needs a first action in `docs/runbooks/`. Backups: `docs/runbooks/backups.md`.
