---
name: security-baseline
description: Security rules: sessions, CSP, rate limits, uploads, secrets.
---

# security-baseline

- Sessions: opaque tokens hashed in Postgres, `__Host-` cookies, idle + absolute timeouts.
- CSP nonce in `apps/web/src/proxy.ts`; JSON-LD escapes `<`.
- Rate limits `@RateLimit(bucket, perMinute)` + Turnstile on sign-in, checkout, claims, contact,
  stock alerts. Verify with `node scripts/cost-drill.mjs`.
- Uploads: allowlist, re-encode with sharp, private keys under `private/`.
- Checklist before launch: `docs/security/pentest-checklist.md`.
