---
description: Start the next slice from docs/PLAN.md
---

Read AGENTS.md, docs/MASTER_PROMPT.md, docs/SPEC.md and docs/PLAN.md. Take the next open slice
($ARGUMENTS if given). Plan -> invariant tests first -> implement -> `pnpm verify:quick` ->
integration tests -> stack (`docker compose up --build`, smoke, e2e flow, Playwright) -> review
with the security-reviewer and design-reviewer agents -> update docs/PLAN.md and an ADR ->
Conventional Commit -> STOP with a report (Done / Decisions / Open questions / Next step).
