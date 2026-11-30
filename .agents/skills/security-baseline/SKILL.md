---
name: security-baseline
description: 'Sessions, CSP, rate limits, uploads, env validation and secrets. Use when touching authentication, a public form, an upload, response headers or configuration.'
---

# security-baseline

- Sessions: opaque tokens hashed in Postgres, `__Host-` cookies, idle and absolute timeouts.
- CSP nonce in `apps/web/src/proxy.ts`; JSON-LD escapes `<`. No third-party script or asset hosts.
- Rate limits: `@RateLimit(bucket, perMinute)` plus Turnstile on sign-in, checkout, claims, contact
  and stock alerts. Verify with `node scripts/cost-drill.mjs`.
- Uploads: allowlist, images re-encoded with sharp, 3D models optimised in a limited worker thread;
  originals and evidence only under `private/`, which the media route never serves.
- Env: add variables to the app's schema (`apps/api/src/config/env.ts`, `apps/worker/src/env.ts`,
  `apps/web/src/env.ts`, `apps/admin/src/env.ts`) with a production rule. Never read `process.env`
  elsewhere, and never print a value in an error.
- Secrets never enter the repository; unknown values are `[XXXXX]`. gitleaks scans the whole history.
- Actions logs of a public repository are public: never print customer data, addresses or plans.
- Update `docs/security/threat-model.md` for a new entry point; before launch work through
  `docs/security/pentest-checklist.md`.
