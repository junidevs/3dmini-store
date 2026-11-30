---
name: returns-claims
description: 'Withdrawals, claims with photo evidence and the order help wizard. Use when changing returns, complaints, refund eligibility or order help.'
---

# returns-claims

- Withdrawal (Art. 11a CRD): two steps on the order page, statement append-only, acknowledgment
  e-mail to both addresses. Wording awaits the lawyer.
- Claims: daily code (`ShopService.claimCode`), photos re-encoded and private, EXIF signal, risk
  score; a person decides (`decideClaim`).
- Help wizard: `resolveHelp()` in `packages/contracts/src/commerce/launch.ts`, UI `apps/web/src/components/order-help.tsx`.
- Runbook: `docs/runbooks/fraudulent-claims.md`.
