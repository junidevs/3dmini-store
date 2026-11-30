---
name: api-contracts
description: 'Zod contracts, NestJS controllers, problem+json errors and OpenAPI. Use when adding or changing an API endpoint, its input or output, or an error code.'
---

# api-contracts

- Inputs are strict Zod schemas in `packages/contracts`; controllers use `@Body({ schema })`.
- Errors: `ProblemException.*` -> RFC 9457 problem+json; never leak internals.
- Admin endpoints live under `/v1/admin` with `@Roles([...])` (owner always allowed) and an audit
  entry for every mutation (`AuditService.record`).
- After changing schemas: `pnpm openapi` and commit `docs/api/openapi.json`.
