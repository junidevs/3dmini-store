# apps/admin

Next.js 16, Polish UI, hostname `admin.<apex>` behind Cloudflare Access.

- Talks to `/v1/admin/*` server-side only (`src/lib/api.ts`) and forwards the
  `cf-access-jwt-assertion` header; nothing else from the browser is forwarded.
- Read-only in Phase 2. Editing (products, themes, settings) arrives with S1 and S10 and must
  write audit log entries and use step-up auth for prices.
- Every new screen gets a section in `docs/admin-guide/` (Polish, for a non-developer).
