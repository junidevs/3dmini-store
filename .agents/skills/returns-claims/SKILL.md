---
name: returns-claims
description: Withdrawal function, claims with evidence, spare parts, help wizard.
---

# returns-claims

- Withdrawal (Art. 11a CRD): two steps on the order page, statement append-only, acknowledgment
  e-mail to both addresses. Wording awaits the lawyer.
- Claims: daily code (`ShopService.claimCode`), photos re-encoded and private, EXIF signal, risk
  score; a person decides (`decideClaim`).
- Help wizard: `resolveHelp()` in `commerce/launch.ts`, UI `apps/web/src/components/order-help.tsx`.
- Runbook: `docs/runbooks/fraudulent-claims.md`.
