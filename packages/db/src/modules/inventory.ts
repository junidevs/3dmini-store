import { and, eq, sql } from 'drizzle-orm';
import type { Executor } from '../outbox.js';
import { stockReservations } from '../schema/commerce.js';
import { inventoryLevels, stockMovements } from '../schema/inventory.js';

/*
 * Inventory write API (ADR-0010, ADR-0031): the ONLY code that writes inventory_levels,
 * stock_movements and stock_reservations (scripts/check-boundaries.mjs enforces it). Callers
 * pass their transaction, so stock changes commit or roll back with the business change.
 * Every decrement is a conditional UPDATE (never oversells, never below the reserved quantity).
 */

/** A new variant starts with an empty shelf. */
export async function createInventoryLevel(tx: Executor, variantId: string): Promise<void> {
  await tx.insert(inventoryLevels).values({ variantId, onHand: 0, reserved: 0 });
}

export interface StockAdjustment {
  variantId: string;
  delta: number;
  reason: string;
  actor: string;
  note?: string | null;
  reference?: string | null;
}

/**
 * Manual stock change with a reason code; refuses to go below the reserved quantity.
 * Returns the new on-hand quantity, or null when the variant does not exist or the change
 * would oversell (callers distinguish with `inventoryExists`).
 */
export async function adjustOnHand(
  tx: Executor,
  input: StockAdjustment,
): Promise<{ onHand: number } | null> {
  const [row] = await tx
    .update(inventoryLevels)
    .set({ onHand: sql`${inventoryLevels.onHand} + ${input.delta}` })
    .where(
      and(
        eq(inventoryLevels.variantId, input.variantId),
        sql`${inventoryLevels.onHand} + ${input.delta} >= ${inventoryLevels.reserved}`,
      ),
    )
    .returning({ onHand: inventoryLevels.onHand });
  if (!row) return null;
  await recordMovement(tx, input, row.onHand);
  return row;
}

export async function inventoryExists(tx: Executor, variantId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: inventoryLevels.variantId })
    .from(inventoryLevels)
    .where(eq(inventoryLevels.variantId, variantId))
    .limit(1);
  return Boolean(row);
}

/** Goods come back to the shelf (returns): unconditional increase, with a movement record. */
export async function restock(tx: Executor, input: StockAdjustment): Promise<void> {
  const [row] = await tx
    .update(inventoryLevels)
    .set({ onHand: sql`${inventoryLevels.onHand} + ${input.delta}` })
    .where(eq(inventoryLevels.variantId, input.variantId))
    .returning({ onHand: inventoryLevels.onHand });
  if (row) await recordMovement(tx, input, row.onHand);
}

/** A cancelled, already-committed line puts its units back on the shelf. */
export async function returnToShelf(
  tx: Executor,
  variantId: string,
  quantity: number,
): Promise<void> {
  await tx
    .update(inventoryLevels)
    .set({ onHand: sql`${inventoryLevels.onHand} + ${quantity}` })
    .where(eq(inventoryLevels.variantId, variantId));
}

/** Holds `quantity` units for checkout; false = not enough free stock (no partial holds). */
export async function reserve(tx: Executor, variantId: string, quantity: number): Promise<boolean> {
  const ok = await tx
    .update(inventoryLevels)
    .set({ reserved: sql`${inventoryLevels.reserved} + ${quantity}` })
    .where(
      and(
        eq(inventoryLevels.variantId, variantId),
        sql`${inventoryLevels.onHand} - ${inventoryLevels.reserved} >= ${quantity}`,
      ),
    )
    .returning({ v: inventoryLevels.variantId });
  return ok.length > 0;
}

/** Takes free stock directly (late payment after the reservation expired); false = none left. */
export async function takeFreeStock(
  tx: Executor,
  variantId: string,
  quantity: number,
): Promise<boolean> {
  const took = await tx
    .update(inventoryLevels)
    .set({ onHand: sql`${inventoryLevels.onHand} - ${quantity}` })
    .where(
      and(
        eq(inventoryLevels.variantId, variantId),
        sql`${inventoryLevels.onHand} - ${inventoryLevels.reserved} >= ${quantity}`,
      ),
    )
    .returning({ v: inventoryLevels.variantId });
  return took.length > 0;
}

export async function createReservation(
  tx: Executor,
  input: { orderId: string; variantId: string; quantity: number; ttlMinutes: number },
): Promise<void> {
  await tx.insert(stockReservations).values({
    orderId: input.orderId,
    variantId: input.variantId,
    quantity: input.quantity,
    expiresAt: sql`now() + make_interval(mins => ${input.ttlMinutes})`,
    status: 'active',
  });
}

/** Stock leaves the shelf: reserved -> sold (on_hand and reserved both decrease). */
export async function commitReservations(tx: Executor, orderId: string): Promise<void> {
  const active = await tx
    .select()
    .from(stockReservations)
    .where(and(eq(stockReservations.orderId, orderId), eq(stockReservations.status, 'active')));
  for (const r of active) {
    await tx
      .update(inventoryLevels)
      .set({
        onHand: sql`${inventoryLevels.onHand} - ${r.quantity}`,
        reserved: sql`${inventoryLevels.reserved} - ${r.quantity}`,
      })
      .where(eq(inventoryLevels.variantId, r.variantId));
    await tx
      .update(stockReservations)
      .set({ status: 'committed', settledAt: new Date() })
      .where(eq(stockReservations.id, r.id));
  }
}

/**
 * Order cancelled: active holds are released, committed units go back on the shelf, and every
 * reservation of the order ends `released`.
 */
export async function releaseOrderStock(tx: Executor, orderId: string): Promise<void> {
  const reservations = await tx
    .select()
    .from(stockReservations)
    .where(eq(stockReservations.orderId, orderId));
  for (const r of reservations) {
    if (r.status === 'active') {
      await tx
        .update(inventoryLevels)
        .set({ reserved: sql`${inventoryLevels.reserved} - ${r.quantity}` })
        .where(eq(inventoryLevels.variantId, r.variantId));
    } else if (r.status === 'committed') {
      await returnToShelf(tx, r.variantId, r.quantity);
    }
    if (r.status !== 'released')
      await tx
        .update(stockReservations)
        .set({ status: 'released', settledAt: new Date() })
        .where(eq(stockReservations.id, r.id));
  }
}

/**
 * Reservation sweeper (worker): releases the expired active holds of one order, skipping rows
 * another transaction is settling. Returns how many holds were released.
 */
export async function releaseExpiredReservations(tx: Executor, orderId: string): Promise<number> {
  const rows = await tx.execute<{ id: string; variant_id: string; quantity: number }>(sql`
    SELECT id, variant_id, quantity FROM stock_reservations
    WHERE order_id = ${orderId} AND status = 'active' AND expires_at <= now()
    FOR UPDATE SKIP LOCKED`);
  for (const r of rows.rows) {
    await tx
      .update(inventoryLevels)
      .set({ reserved: sql`${inventoryLevels.reserved} - ${r.quantity}` })
      .where(eq(inventoryLevels.variantId, r.variant_id));
    await tx
      .update(stockReservations)
      .set({ status: 'released', settledAt: new Date() })
      .where(eq(stockReservations.id, r.id));
  }
  return rows.rows.length;
}

async function recordMovement(tx: Executor, input: StockAdjustment, onHandAfter: number) {
  await tx.insert(stockMovements).values({
    variantId: input.variantId,
    delta: input.delta,
    onHandAfter,
    reason: input.reason,
    note: input.note ?? null,
    actor: input.actor,
    reference: input.reference ?? null,
  });
}
