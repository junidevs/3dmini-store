# AGENTS.md (bootstrap)

This repository is built from scratch by an AI coding agent working with a human owner.
This is the bootstrap version. In Phase 2 the agent replaces it with the full AGENTS.md,
but keeps the "Read first" list below.

## Read first, at the start of every session

1. `docs/MASTER_PROMPT.md` - project inputs, rules, architecture, phases and STOP gates.
   Highest authority in this repository.
2. `docs/SPEC.md` - feature scope with priorities [P0] / [P1] / [P2].
3. `docs/PLAN.md` - current phase, slice status and the next step.

If any of these files is missing, stop and tell the owner instead of guessing.

## Rules from the first minute

- Follow the phases in `docs/MASTER_PROMPT.md`. Phases 0 and 1 end with a STOP and wait
  for the owner's approval.
- Never invent secrets, keys or company data. Unknown values are written as `[XXXXX]`.
- Verify before claiming: run the commands and report the results.
- Every commit follows Conventional Commits: `feat(scope): ...`, `fix(scope): ...`,
  `docs: ...`, `chore: ...`, `test(scope): ...`, `refactor(scope): ...`.
- Before ending a session: update `docs/PLAN.md` (status, what was done, next step) and
  write any decision to `docs/adr/NNNN-title.md`.
- Talk to the owner in Polish. Code, comments and technical docs are in English;
  `docs/admin-guide/` is in Polish.

## Repository state

Until Phase 2 the repository contains only `AGENTS.md` and `docs/`.
The target layout is described in `<architecture>` in `docs/MASTER_PROMPT.md`.