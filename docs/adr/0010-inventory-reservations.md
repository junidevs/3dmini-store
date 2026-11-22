# ADR-0010: Inventory reservations and limited drops

- Status: Accepted (implemented in slice S4)
- Date: 2026-11-23

## Decision
- PostgreSQL is the only source of truth. `inventory_levels(variant_id, on_hand, reserved)` with
  `CHECK (reserved >= 0 AND reserved <= on_hand)`.
- Reserve in one transaction with a conditional update:
  `UPDATE inventory_levels SET reserved = reserved + :qty WHERE variant_id = :id AND
  on_hand - reserved >= :qty RETURNING ...`. Multi-line carts touch rows in ascending
  `variant_id` order. Insert `stock_reservations(expires_at)` and enqueue a delayed
  `inventory.release-reservation` job in the same transaction. A sweeper runs every minute.
- Drop caps per customer and per IP (HMAC of the IP) enforced in the same transaction through
  `drop_claims`; Turnstile is verified before reserving.
- Pre-orders: availability type `preorder` with a ship window; reservations count against a
  pre-order cap instead of on-hand stock.
- Reservation TTL comes from platform settings and is validated to be >= Stripe session expiry
  + 5 min. BLIK/P24 `processing` extends the reservation.

## Verification
Invariant test: 100 parallel reservations for 5 units -> exactly 5 succeed, stock is never
negative, zero leaked reservations after the sweeper.
