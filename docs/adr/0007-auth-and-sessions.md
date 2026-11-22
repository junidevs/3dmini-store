# ADR-0007: Authentication and sessions

- Status: Accepted (implemented in slice S5; admin part in Phase 2 skeleton + S10)
- Date: 2026-11-23

## Decision
- Own session layer, no auth SaaS. Opaque 256-bit random token; only its SHA-256 hash is stored
  in `sessions`. Cookie `__Host-sid` (HttpOnly, Secure, Path=/; SameSite=Lax on the storefront
  for P24/BLIK redirects, Strict on admin). Rotation on login and privilege change. Timeouts:
  idle 30 min / absolute 12 h for admin; idle 30 days / absolute 90 days for customers.
- Customers: magic link (single-use, 15 min, stored hashed) + passkeys (@simplewebauthn 14.x).
  Guest checkout by default. WebAuthn RP ID `<apex>`.
- Admin: passkey + TOTP, RBAC roles `owner, ops, production, support, content`; step-up
  re-authentication (fresh assertion < 5 min) for refunds, price changes and PII export.
  RP ID `admin.<apex>`. The hostname is also behind Cloudflare Access (independent layer).
- Origin / `Sec-Fetch-Site` check on every state-changing request; CORS closed except the
  allowlisted admin and MCP origins.
- Local dev only: `AUTH_DEV_LOGIN=true` enables a seeded dev admin without passkeys. Production
  refuses to boot when that variable is set.

## Consequences
Session list with revoke in account and admin; login alerts by email; tokens never stored in
localStorage.
