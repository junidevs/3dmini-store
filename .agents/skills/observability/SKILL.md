---
name: observability
description: Logs, traces, health, runbooks.
---

# observability

- pino with PII redaction (`packages/observability`), OpenTelemetry bootstrap before Nest.
- Health: `/v1/health/live|ready`, worker heartbeat file; smoke test `scripts/smoke.sh`.
- Runbooks in `docs/runbooks/` (restore, webhook replay, stuck jobs, oversell, secrets, DDoS,
  fraudulent claims).
