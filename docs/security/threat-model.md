# Threat model (STRIDE, P0)

Scope: storefront, admin, api, worker, PostgreSQL, Cloudflare edge, Stripe/Furgonetka/
Fakturownia integrations. Reviewed at the end of every slice that touches a listed asset.

## Assets
Money flows (orders, payments, refunds), stock of limited drops, customer PII, admin accounts,
3D source sculpts, session tokens, API keys, backups, monthly infrastructure budget.

## Trust boundaries
1. Browser -> Cloudflare (WAF, Turnstile, rate limit) -> Tunnel -> web/admin.
2. web/admin -> api (private Docker network, no public port).
3. api/worker -> PostgreSQL (app role without DDL, no UPDATE/DELETE on audit_logs).
4. Third-party webhooks -> api (signature verified).
5. GitHub Actions -> GHCR -> VPS (deploy key, least privilege).

## Threats and controls
| # | Threat | STRIDE | Controls | Test |
| --- | --- | --- | --- | --- |
| T1 | Price tampering (client sends price/total/currency) | T | Zero-trust pricing: only ids/quantities accepted; strict Zod (unknown keys rejected); Semgrep rule bans price-like fields in cart/checkout DTOs | contract tests + Semgrep in CI |
| T2 | Coupon brute force | S/I | Per-IP + per-session token bucket on coupon endpoint, uniform errors, Turnstile after N failures, long random codes | rate-limit integration test |
| T3 | Drop bots / scalping | D/E | Turnstile before reserve, per-customer and per-IP caps (ADR-0010), Cloudflare rate rule, waitlist + scheduled release | k6 drop test |
| T4 | Card testing | S | Stripe Radar, Turnstile on checkout, velocity limits per IP/session, no card form outside Stripe iframes | monitoring of payment failure rate |
| T5 | COD abuse (unpicked parcels) | R | COD max value, fee, block after unpicked COD, COD only PL | unit tests on eligibility |
| T6 | Fake damage claims (AI images) | S/R | In-browser camera only, one-time code on paper, EXIF/C2PA/pHash/AI score as signals, pack-out evidence, human decision | claim flow E2E |
| T7 | Webhook spoofing / replay | S/T | Raw-body signature verify, timestamp tolerance, `processed_webhook_events` dedupe in same tx, re-fetch object | webhook integration tests |
| T8 | IDOR on orders, claims, invoices | I | Every query scoped by owner (customer id or guest lookup token); UUIDs not used as authorization; tests per endpoint | authorization test matrix |
| T9 | Session theft / fixation | S | `__Host-` cookies, HttpOnly, Secure, rotation, idle/absolute timeouts, session revoke list, no tokens in localStorage | session tests |
| T10 | CSRF | T | SameSite + Origin/Sec-Fetch-Site check on mutations; no CORS | integration test |
| T11 | XSS / CSP bypass | T/E | Per-request nonce CSP in proxy.ts, no `unsafe-inline` scripts, no raw HTML/CSS from admin, theme tokens regex-validated, React escaping | CSP header test, Semgrep |
| T12 | Admin takeover | E | Cloudflare Access + passkey + TOTP, RBAC, step-up for refunds/prices/PII, audit hash chain, login alerts | auth E2E |
| T13 | MCP prompt injection (P1) | E/I | Read-only tools, explicit user confirmation for safe actions, no refunds/claims approval | P1 |
| T14 | Cost attacks: asset hot-linking | D | Signed R2 URLs <= 5 min, per-session quotas, Cloudflare cache | quota tests |
| T15 | Cost attacks: search abuse | D | Client-side index (no server search), CDN-cached JSON | n/a |
| T16 | Cost attacks: email flooding | D | Turnstile on forms, per-address and per-IP email limits, Brevo quota alert at 70% | rate-limit test |
| T17 | Unbounded work (large pages, uploads, arrays) | D | Hard limits (nfr-and-budgets.md), request timeouts, pagination caps | contract tests |
| T18 | Supply-chain compromise | T/E | pnpm `minimumReleaseAge`, `onlyBuiltDependencies`, lockfile, osv-scanner, SBOM, Actions pinned by SHA, Renovate | CI gates |
| T19 | Secret leakage | I | No secrets in repo (gitleaks), env validated at boot, `[XXXXX]` placeholders refused in production, PII redaction in logs | gitleaks in CI, boot test |
| T20 | Backup theft / ransomware | I/D | Client-side encrypted backups (age / PGP, public keys only on the server), bucket lock, second provider, weekly restore test of dump and WAL-G (ADR-0031) | restore job, PITR drill in CI |
| T21 | Origin exposure / DDoS | D | No public IP ingress (Tunnel), Cloudflare WAF managed rules, rate rule on checkout/auth | external scan |
| T22 | SQL injection | T/I | Drizzle parameterized queries; `sql` template only with bound params; Semgrep rule against `sql.raw` with input | Semgrep |
| T23 | Malicious or huge 3D upload (decompression bomb, parser bug, CPU/memory exhaustion) | D/E | Staff-only upload behind Access; glTF header check; source kept private; optimisation in a worker thread with heap cap, hard timeout and an 8M-triangle source limit; one model at a time; output budgets checked (ADR-0031) | worker unit + integration tests |
| T24 | Tampered or substituted image at deploy | T/E | Images built once in CI with SBOM, provenance and GitHub artifact attestation; deploy verifies the attestation (repo + `ci.yml` signer) and the server refuses other digests (ADR-0031) | deploy rehearsal |
| T25 | Backup deletion with a leaked server token (R2 has no write-only tokens) | D | R2 bucket lock 30 days on `db/` and `wal-g/`, second provider (B2 key without delete), heartbeat alerts, weekly restore of dump and WAL-G | restore drill |

## Residual risks / open items
- Anything rendered in a browser (3D meshes, images) can be extracted; watermarks and decimation
  deter and trace leaks.
- CodeQL on a private repo needs GitHub code security licence - Semgrep is the gate until then.
