---
name: cost-guardrails
description: Cost caps and budget monitoring (ADR-0018).
---

# cost-guardrails

- Fixed-price compute only; every usage-billed service capped.
- E-mail quota: stock alerts batched (`STOCK_ALERT_BATCH`), rate limits on mail-sending routes.
- Admin -> Koszty usług + weekly report vs `finance.monthly_budget_cap`.
- Drill: `docs/security/cost-attack-drill.md`.
