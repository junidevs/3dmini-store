---
name: production-craft
description: 'Printers, resins, the print queue, limited editions and unit costs. Use when changing the production workflow or craft data in the back office.'
---

# production-craft

- Catalogs: `printers`, `resins` (admin -> Produkcja -> Drukarki i żywice).
- Print jobs: `PRINT_JOB_FLOW` in `packages/contracts/src/commerce/launch.ts`; start moves paid lines
  to `in_production`; resin is consumed when the plate leaves the printer; low resin -> admin task.
- Edition numbers are assigned when a limited line enters `packing`.
- Unit cost per variant: `variant_costs` + `unitCostMinor()`.
