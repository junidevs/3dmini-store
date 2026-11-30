---
name: inventory-reservations
description: 'Stock, reservations and limited drops without overselling (ADR-0010). Use when code reads or changes stock, reservations, edition numbers or drop limits.'
---

# inventory-reservations

- `packages/db/src/modules/inventory.ts` is the only code that writes `inventory_levels`,
  `stock_movements` and `stock_reservations`. Call it with your transaction; never write those
  tables elsewhere (`pnpm check:boundaries` fails).
- Checkout reserves with `inventory.reserve()`, one conditional `UPDATE` per line, in ascending
  variant id order (prevents deadlocks). `false` means no stock: roll back, never hold part of a line.
- Reservations expire (`inventory.reservation_ttl_minutes`); the worker releases them every minute
  with `releaseExpiredReservations()` and cancels the unpaid order.
- Payment calls `commitReservations()`. A payment after expiry tries `takeFreeStock()` and
  otherwise backorders the line. Cancelling calls `releaseOrderStock()`.
- Drops: `productType = limited` with a future `publishAt` shows a countdown and a waitlist; the cap
  is `drops.max_units_per_customer`.
- Verify: `packages/db/src/db.int.test.ts` (concurrency), `pnpm test:integration`, `load/k6-drop.js`.
