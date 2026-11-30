---
name: finance-pack
description: 'Invoices, credit notes, payout reconciliation, the accountant pack and the cost dashboard. Use when changing invoicing, refund documents, payout imports or finance reports.'
---

# finance-pack

- InvoicingPort: `apps/worker/src/invoicing.ts` (fake numbering or Fakturownia). Credit notes per
  refund (`creditNotes`, KOR numbering) or an admin task for the SaaS.
- Reconciliation: `payoutRowsFromCsv()` + `reconcile()`; mismatches -> `admin_tasks`.
- Accountant pack: worker `finance.accountant-pack` on the 1st; admin -> Raporty i VAT CSVs.
- Cost dashboard: `cost_entries` vs setting `finance.monthly_budget_cap`; weekly e-mail.
