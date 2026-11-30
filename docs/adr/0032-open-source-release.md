# ADR-0032: Open-source release

- Status: accepted
- Date: 2026-11-30
- Supersedes: decision 9 of [ADR-0031](0031-production-readiness.md) (packages only) and
  decision 7 of [ADR-0001](0001-phase-0-discovery-decisions.md) (private repository)

## Context

The owner decided to publish the whole repository so that anyone can use it. A pre-release audit
found no real credentials. It did find third-party design screenshots, a private project brief
and plan, and a product from a local database in the recorded fixtures. It also found workflows
that would print operational data into public logs.

## Decisions

1. **MIT for the whole repository**, copyright holder `junidevs`. Redistributed fonts and the
   Draco decoder keep their licences (`THIRD_PARTY_NOTICES.md`). The npm packages stay
   `"private": true` until someone decides to publish them.
2. **History rewritten before the first push.** The private brief, the plan, the reference
   screenshots and the budget amount were removed from every commit. `docs/SPEC.md` and the ADRs
   are the public source of scope and decisions.
3. **Only seed data in fixtures and tests.** The 3D budget test uses a seeded product and fails
   when the stage does not start; before, it was skipped without the local product. It was
   checked against the reintroduced render loop: 2.38 s of JavaScript in 4 idle seconds (limit
   1 s), and 0.00 s with the fix.
4. **Public workflow safety.** Deploy accepts only a successful CI run for a push from this
   repository, because a fork branch can also be called `main`. Terraform plan, drift and apply
   and the production restore drill run only when the repository is private. Failed deploys keep
   container logs on the server.
5. **gitleaks allowlist by value** (`.gitleaks.toml`) instead of commit fingerprints, which break
   when history changes.
6. **Agent skills** have valid YAML, say when to use them and match the current code.

## Consequences

- Commit hashes from before 2026-11-30 no longer exist in this repository.
- Anyone who runs Terraform or production restore drills needs a private operations repository.
  Moving those workflows there is not done yet.
- Artifact attestations need a public repository, or GitHub Enterprise Cloud for a private one.
- The workflows and the external services still need a first real run.
