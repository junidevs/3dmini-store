# ADR-0024: Names, ElevenLabs-style light/dark design, local admin identity

- Status: Accepted
- Date: 2026-11-23
- Deciders: owner, AI agent

## Context
After the Phase 2 STOP the owner answered the open questions from PLAN.md.

## Decision
1. **Names.** GitHub organization, repository and customer-facing brand are `3dmini-store`.
   The domain uses the same name; the top-level domain is still open (`3dmini-store.<TLD>`,
   [TBD]). Internal package names stay `@3dmini/*` (codename, not customer-facing).
   The `brand.name` setting defaults to `3dmini-store`.
2. **Design.** Direction A "Atelier" is the default, styled after ElevenLabs in both a light and
   a dark mode (DESIGN.md): near-white / true-black pages, black/white pill CTAs, Geist (OFL)
   at regular/medium weight for headlines, thin borders, rounded cards. Mode follows the OS and
   can be switched in the header (cookie `mode`, rendered server-side). Direction B "Forge"
   stays a category theme for drops. Fraunces, Manrope and JetBrains Mono are dropped in favour
   of Geist + Geist Mono.
3. **Admin access for now.** Work continues locally on mocks and seed data only. The admin API
   in `dev` mode acts as the seeded staff user `seed@admin` (role owner, env
   `ADMIN_DEV_EMAIL`), shown in the admin sidebar. Cloudflare Access staff emails are set when
   production is prepared; `dev` mode stays refused when `APP_ENV=production`.
4. **Server / production** is postponed by the owner; deploy stays disabled
   (`DEPLOY_ENABLED=false`).

## Consequences
- `<project_inputs>` in MASTER_PROMPT still says `[TBD]` for BRAND_NAME/DOMAINS/org: it is
  owner-editable, so the agent proposes the change and the owner applies it (or grants
  permission).
- Existing local databases keep the old `owner@3dmini.local` staff row; `docker compose down -v`
  reseeds with `seed@admin`.
