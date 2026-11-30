# Contributing

Thanks for helping. This is a modular monolith in a pnpm + Turborepo workspace; `AGENTS.md`
is the map (commands, architecture, golden rules) and `docs/adr/` explains the decisions.

## Setup

```bash
corepack enable && pnpm install
docker compose up --build        # whole stack: http://localhost:3000, admin :3001, api :4000
pnpm dev:mock                    # storefront only, no backend (MSW)
```

## Before you open a pull request

```bash
pnpm verify:quick                # lint, typecheck, unit tests, module boundaries
pnpm test:integration            # PostgreSQL + S3 emulator in Docker
pnpm format                      # Prettier
```

- **Conventional Commits** (`feat(scope): lowercase subject`), enforced by commitlint.
- **Money** is integer minor units with a currency; prices are computed on the server only.
- **Module boundaries**: a module writes only its own tables (`docs/architecture/modules.md`);
  `pnpm check:boundaries` fails on new cross-context writes.
- **Migrations**: never edit an applied migration; add one with `pnpm db:generate`.
- **Settings**: business constants go to the settings registry, not into code.
- **No secrets**: unknown values are written as `[XXXXX]`; `.env*` files are never committed.
- **Dependencies**: pinned to versions at least 3 days old (`node scripts/pin-mature.mjs`).

Pull requests run CI (quality and integration in parallel, then the Docker stack with smoke,
E2E, Lighthouse and both restore drills). CI on pull requests from forks has no secrets.

## Licence

The whole repository is [MIT](LICENSE). By contributing you agree that your contribution is
released under the same licence. Only add images, models, fonts or code that you are allowed to
share, and list redistributed files in `THIRD_PARTY_NOTICES.md`. Do not add data recorded from
your own shop or database.
