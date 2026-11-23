# apps/api

NestJS 12 + Fastify, global prefix `/v1`. Entry: `src/main.ts` -> `src/bootstrap.ts` (`createApp`).

- Validate every input with a Zod schema from `@3dmini/contracts` through
  `@Query({ schema })` / `@Param('x', { schema })` / `@Body({ schema })`. Schemas are `.strict()`.
- Use explicit `@Inject(Token)` on every constructor parameter (tests run without decorator
  metadata).
- Errors: throw `ProblemException` (RFC 9457). Never leak internals.
- Market/currency comes from `MarketsService.forRequest()` - never from a client price field.
- Admin routes use `AdminGuard` (Cloudflare Access JWT in production).
- Integration tests: `src/*.int.test.ts` (Testcontainers), run with `pnpm test:integration`.
