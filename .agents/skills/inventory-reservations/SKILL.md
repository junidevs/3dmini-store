---
name: inventory-reservations
description: Stock reservations, drops and oversell prevention (ADR-0010).
---

# inventory-reservations

- Reserve in the checkout transaction with a conditional update per line, ascending variant id:
  `UPDATE inventory_levels SET reserved = reserved + q WHERE on_hand - reserved >= q`.
- `stock_reservations` rows expire (`inventory.reservation_ttl_minutes`); the worker sweeper
  releases them every minute and cancels unpaid orders.
- Payment commits reservations (on_hand and reserved both decrease); late payment after expiry
  re-takes stock or backorders the line.
- Drops: `productType = limited`, `publishAt` in the future shows a countdown + waitlist; caps from
  `drops.max_units_per_customer`.
- Verify with `packages/db/src/db.int.test.ts` (concurrency) and `load/k6-drop.js`.
