---
name: cost-guardrails
description: 'Limits that stop a feature from creating unbounded cost (ADR-0018). Use when adding an endpoint, job, e-mail, upload or paid integration that anonymous users can trigger.'
---

# cost-guardrails

- Fixed-price compute only; every usage-billed service capped.
- E-mail quota: stock alerts batched (`STOCK_ALERT_BATCH`), rate limits on mail-sending routes.
- Admin -> Koszty usług + weekly report vs `finance.monthly_budget_cap`.
- Drill: `docs/security/cost-attack-drill.md`.
