# Runbook: oversell incident

The reservation model (ADR-0010) prevents overselling of in-stock items: one conditional
`UPDATE ... WHERE on_hand - reserved >= qty` per line, in ascending variant order, inside the
checkout transaction. If an oversell is reported anyway:

1. Freeze the product: admin -> Produkty -> status "draft" (or flag `checkout.enabled` OFF for
   a whole drop).
2. Facts: `select * from inventory_levels where variant_id = '<id>';` and
   `select * from stock_movements where variant_id = '<id>' order by created_at desc limit 50;`
   Manual stock edits (counted stock lower than system stock) are the usual cause.
3. Lines that cannot be fulfilled: move them to "backordered" with a new ship window, write to
   the customers (ticket, canned reply) and offer cancellation with a full refund.
4. Correct the stock with a "correction" movement - never edit `inventory_levels` directly.
5. If code was the cause, add a regression test to `packages/db/src/db.int.test.ts`, then run
   `load/k6-drop.js` against staging.
