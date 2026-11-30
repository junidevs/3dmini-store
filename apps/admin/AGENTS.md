# apps/admin

Next.js 16, Polish UI, hostname `admin.<apex>` behind Cloudflare Access.

- Talks to `/v1/admin/*` server-side only (`src/lib/api.ts`) and forwards the
  `cf-access-jwt-assertion` header; nothing else from the browser is forwarded.
- Every mutation is a server action that calls the API; the API checks roles and writes the
  audit log. Env comes from `src/env.ts` (validated at boot), never from `process.env`.
- Every new screen gets a section in `docs/admin-guide/` (Polish, for a non-developer).
