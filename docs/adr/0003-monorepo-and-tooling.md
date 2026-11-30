# ADR-0003: Monorepo and tooling

- Status: Accepted; package build model refined by [ADR-0023](0023-phase-2-implementation-notes.md)
- Date: 2026-11-23

## Context
The project brief fixes a TypeScript modular monolith (Next.js web + admin, NestJS api + worker) in
one repository. The owner chose the tooling on 2026-11-23. Versions were resolved with
`pnpm view <pkg> version` on 2026-11-23.

## Decision
| Area | Choice | Pinned version |
| --- | --- | --- |
| Runtime | Node.js 24 LTS | 24.x (`.nvmrc`, Docker `node:24-alpine`) |
| Package manager | pnpm workspaces (via Corepack) | 10.34.9 |
| Task runner | Turborepo (local + GitHub Actions cache, Vercel remote cache off) | 2.11.x |
| Language | TypeScript `strict` | 6.0.x |
| Lint / format | ESLint 10 flat config + typescript-eslint (type-aware) + Prettier | latest |
| API HTTP | NestJS 12 on Fastify | 12.6.x |
| UI primitives | Radix UI + Tailwind CSS v4 tokens | radix-ui 1.8.x, tailwindcss 4.3.x |
| Tests | Vitest, Testcontainers, Playwright | vitest 5.x |

- **TypeScript 6.0, not 7.0.** TS 7 (native Go compiler) is `latest`, but typescript-eslint
  supports only `>=4.8.4 <6.1.0`. Type-aware rules (`no-floating-promises`,
  `no-misused-promises`, `switch-exhaustiveness-check`) protect money and webhook code, so they
  win over compile speed. Renovate does not bump TypeScript past 6.0 until typescript-eslint
  supports it.
- **pnpm 10.34.9, not 12.x.** pnpm 12 is three months old and changes configuration defaults;
  10.x is still maintained. Supply-chain settings live in `pnpm-workspace.yaml`
  (`onlyBuiltDependencies`, `minimumReleaseAge`). Upgrade in a separate PR.
- **Fastify** for lower CPU per request on one VPS, built-in body limits and raw body for
  Stripe signatures.
- **Radix UI + Tailwind** (owner's choice over React Aria): unstyled primitives styled with
  semantic tokens; complex widgets (data tables, date pickers) are composed on top of Radix.
- Internal packages are TypeScript-source packages (`exports` -> `src/*.ts`). Next.js apps
  consume them through `transpilePackages`; NestJS apps are bundled with tsup, so there is no
  build step per package and no stale `dist/`.

## Consequences
- Turborepo caches tasks locally and in CI (keyed on lockfile + inputs).
- Switching to TS 7 later = Renovate PR + replacing type-aware lint rules if still unsupported.
