---
description: 'Build one vertical slice of a feature'
---

Build this slice: $ARGUMENTS. Read AGENTS.md, docs/SPEC.md, docs/architecture/modules.md and the
related ADRs. Plan -> invariant tests first -> implement -> `pnpm verify:quick` -> integration
tests -> stack (`docker compose up --build`, smoke, e2e flow, Playwright) -> review with the
security-reviewer and design-reviewer agents -> ADR for new decisions -> Conventional Commit ->
report (Done / Decisions / Open questions / Next step). Do not push.
