import {
  type LineStatus,
  SHIPPING_METHODS,
  type VariantCostInput,
  nextStatuses,
  unitCostMinor,
} from '@3dmini/contracts';
import {
  type DbHandle,
  claims,
  coupons,
  customers,
  inventoryLevels,
  orderLineEvents,
  orderLines,
  orders,
  payments,
  productTranslations,
  products,
  publishEvent,
  refunds,
  shipments,
  stockMovements,
  ticketMessages,
  tickets,
  variantCosts,
  variantPrices,
  variants,
  withdrawals,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { randomToken } from '../../common/http.js';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import { ShopService } from '../shop/shop.service.js';

const PRODUCTION_STATUSES = [
  'paid',
  'awaiting_cod',
  'backordered',
  'in_production',
  'quality_check',
  'painting',
  'packing',
  'ready_to_ship',
];

/** Operations back office (S7-S9): orders, production, shipping, returns, support, finance. */
@Injectable()
export class AdminOpsService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ShopService) private readonly shop: ShopService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  // ===================================================================== orders
  async listOrders(q: {
    status?: string | undefined;
    q?: string | undefined;
    limit: number;
    offset: number;
  }) {
    const where = and(
      q.status ? eq(orders.status, q.status) : undefined,
      q.q ? or(ilike(orders.number, `%${q.q}%`), ilike(orders.email, `%${q.q}%`)) : undefined,
    );
    const items = await this.db
      .select({
        id: orders.id,
        number: orders.number,
        email: orders.email,
        status: orders.status,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        paymentMethod: orders.paymentMethod,
        shippingMethod: orders.shippingMethod,
        createdAt: orders.createdAt,
        items: sql<number>`(select coalesce(sum(quantity), 0)::int from order_lines ol where ol.order_id = ${orders.id})`,
      })
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(q.limit)
      .offset(q.offset);
    const [count] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(orders)
      .where(where);
    return { items, total: count?.n ?? 0 };
  }

  async orderDetail(id: string) {
    const [order] = await this.db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!order) throw ProblemException.notFound('Order not found');
    const view = await this.shop.orderView(order);
    const [lines, pays, refs, ships, cls] = await Promise.all([
      this.db
        .select()
        .from(orderLines)
        .where(eq(orderLines.orderId, id))
        .orderBy(asc(orderLines.createdAt)),
      this.db
        .select()
        .from(payments)
        .where(eq(payments.orderId, id))
        .orderBy(desc(payments.createdAt)),
      this.db.select().from(refunds).where(eq(refunds.orderId, id)),
      this.db.select().from(shipments).where(eq(shipments.orderId, id)),
      this.db.select().from(claims).where(eq(claims.orderId, id)),
    ]);
    const events = lines.length
      ? await this.db
          .select()
          .from(orderLineEvents)
          .where(
            inArray(
              orderLineEvents.lineId,
              lines.map((l) => l.id),
            ),
          )
          .orderBy(asc(orderLineEvents.at))
      : [];
    return {
      ...view,
      phone: order.phone,
      consents: order.consents,
      lines: lines.map((l) => ({
        ...l,
        next: nextStatuses(l.status as LineStatus),
        events: events.filter((e) => e.lineId === l.id),
      })),
      payments: pays,
      refunds: refs,
      shipmentsDetail: ships,
      claimsDetail: cls,
      refundableMinor:
        pays
          .filter((p) => ['succeeded', 'partially_refunded'].includes(p.status))
          .reduce((a, p) => a + p.amountMinor, 0) - refs.reduce((a, r) => a + r.amountMinor, 0),
    };
  }

  /** Staff line transition with state machine, stock effects and limited-edition numbering. */
  async transitionLine(
    lineId: string,
    to: LineStatus,
    note: string | undefined,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const locked = await tx.execute<{ status: string }>(
        sql`select status from order_lines where id = ${lineId} for update`,
      );
      const [line] = await tx.select().from(orderLines).where(eq(orderLines.id, lineId)).limit(1);
      if (!line || !locked.rows[0]) throw ProblemException.notFound('Line not found');
      const from = line.status as LineStatus;
      if (!nextStatuses(from).includes(to))
        throw ProblemException.unprocessable(`Illegal transition ${from} -> ${to}`);
      if (to === 'packing') {
        const [p] = await tx
          .select({ type: products.productType, edition: products.editionSize })
          .from(products)
          .where(eq(products.id, line.productId))
          .limit(1);
        if (p?.type === 'limited' && line.editionNumber === null) {
          const [max] = await tx
            .select({ n: sql<number>`coalesce(max(edition_number), 0)::int` })
            .from(orderLines)
            .where(eq(orderLines.productId, line.productId));
          const next = (max?.n ?? 0) + 1;
          if (p.edition !== null && next > p.edition)
            throw ProblemException.conflict(
              'Limited edition is sold out (no edition numbers left)',
            );
          await tx.update(orderLines).set({ editionNumber: next }).where(eq(orderLines.id, lineId));
        }
      }
      if (
        to === 'cancelled' &&
        ['paid', 'awaiting_cod', 'backordered', 'in_production'].includes(from) &&
        line.availability === 'in_stock' &&
        from !== 'backordered'
      ) {
        await tx
          .update(inventoryLevels)
          .set({ onHand: sql`${inventoryLevels.onHand} + ${line.quantity}` })
          .where(eq(inventoryLevels.variantId, line.variantId));
      }
      await this.shop.moveLine(tx, lineId, line.orderId, from, to, actor, note);
      await this.shop.refreshOrderStatus(tx, line.orderId);
      await this.audit.record(tx, {
        actor,
        action: 'order_line.transition',
        entity: 'order',
        entityId: line.orderId,
        diff: { lineId, from, to, note },
      });
    });
  }

  async cancelOrder(orderId: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.shop.cancelOrderTx(tx, orderId, 'staff');
      await this.audit.record(tx, {
        actor,
        action: 'order.cancelled',
        entity: 'order',
        entityId: orderId,
      });
    });
  }

  /** FakeShippingAdapter: label + tracking number for all lines that are ready to ship. */
  async createShipment(
    orderId: string,
    input: { weightGrams: number; packaging?: string | undefined },
    actor: string,
  ) {
    return this.db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) throw ProblemException.notFound('Order not found');
      const ready = await tx
        .select()
        .from(orderLines)
        .where(and(eq(orderLines.orderId, orderId), eq(orderLines.status, 'ready_to_ship')));
      if (ready.length === 0)
        throw ProblemException.unprocessable(
          'No lines are ready to ship - move them through packing first',
        );
      const method = SHIPPING_METHODS.find((m) => m.id === order.shippingMethod);
      const tracking = `${(method?.carrier ?? 'FAKE').toUpperCase()}${Date.now().toString().slice(-8)}${randomToken(
        3,
      )
        .replace(/[^A-Z0-9]/gi, '')
        .toUpperCase()}`;
      const grams = (input.packaging ?? '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .reduce<Record<string, number>>((acc, p) => {
          const [mat, g] = p.split(':');
          const n = Number(g);
          if (mat && Number.isFinite(n) && n > 0) acc[mat.trim().toLowerCase()] = Math.round(n);
          return acc;
        }, {});
      const [s] = await tx
        .insert(shipments)
        .values({
          orderId,
          carrier: method?.carrier ?? 'fake',
          method: order.shippingMethod,
          trackingNumber: tracking,
          weightGrams: input.weightGrams,
          packaging: {
            lines: ready.map((l) => l.id),
            materials: grams,
            country: order.countryCode,
          },
        })
        .returning();
      await this.audit.record(tx, {
        actor,
        action: 'shipment.created',
        entity: 'order',
        entityId: orderId,
        diff: { tracking },
      });
      return s;
    });
  }

  async shipShipment(shipmentId: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
      if (!s || s.status !== 'label_created')
        throw ProblemException.conflict('Shipment is not waiting for pickup');
      const lineIds = (s.packaging as { lines?: string[] } | null)?.lines ?? [];
      const lines = await tx
        .select()
        .from(orderLines)
        .where(and(inArray(orderLines.id, lineIds), eq(orderLines.status, 'ready_to_ship')));
      for (const l of lines)
        await this.shop.moveLine(tx, l.id, s.orderId, 'ready_to_ship', 'shipped', actor);
      await tx
        .update(shipments)
        .set({ status: 'shipped', shippedAt: new Date() })
        .where(eq(shipments.id, shipmentId));
      await this.shop.refreshOrderStatus(tx, s.orderId);
      await publishEvent(tx, 'shipping.shipment_shipped', s.orderId, {
        orderId: s.orderId,
        shipmentId,
      });
      await this.audit.record(tx, {
        actor,
        action: 'shipment.shipped',
        entity: 'order',
        entityId: s.orderId,
      });
    });
  }

  /** Delivery (tracking webhook stand-in). COD payments are collected on delivery. */
  async deliverShipment(shipmentId: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
      if (!s || s.status !== 'shipped')
        throw ProblemException.conflict('Shipment is not in transit');
      const lineIds = (s.packaging as { lines?: string[] } | null)?.lines ?? [];
      const lines = await tx
        .select()
        .from(orderLines)
        .where(and(inArray(orderLines.id, lineIds), eq(orderLines.status, 'shipped')));
      for (const l of lines)
        await this.shop.moveLine(tx, l.id, s.orderId, 'shipped', 'delivered', actor);
      await tx
        .update(shipments)
        .set({ status: 'delivered', deliveredAt: new Date() })
        .where(eq(shipments.id, shipmentId));
      await tx
        .update(payments)
        .set({ status: 'succeeded' })
        .where(
          and(
            eq(payments.orderId, s.orderId),
            eq(payments.provider, 'cod'),
            eq(payments.status, 'pending'),
          ),
        );
      await tx
        .update(orders)
        .set({ paidAt: sql`coalesce(${orders.paidAt}, now())` })
        .where(eq(orders.id, s.orderId));
      await this.shop.refreshOrderStatus(tx, s.orderId);
      await publishEvent(tx, 'shipping.shipment_delivered', s.orderId, {
        orderId: s.orderId,
        shipmentId,
      });
      await this.audit.record(tx, {
        actor,
        action: 'shipment.delivered',
        entity: 'order',
        entityId: s.orderId,
      });
    });
  }

  /** Refunds only from admin, owner role, audited (MASTER_PROMPT <payments>). */
  async refund(orderId: string, amountMinor: number, reason: string, actor: string) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select id from orders where id = ${orderId} for update`);
      const pays = await tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.orderId, orderId),
            inArray(payments.status, ['succeeded', 'partially_refunded']),
          ),
        );
      const paid = pays.reduce((a, p) => a + p.amountMinor, 0);
      const [done] = await tx
        .select({ n: sql<number>`coalesce(sum(amount_minor), 0)::bigint`.mapWith(Number) })
        .from(refunds)
        .where(eq(refunds.orderId, orderId));
      const refunded = done?.n ?? 0;
      if (amountMinor > paid - refunded)
        throw ProblemException.unprocessable(
          `Refund exceeds the refundable amount (${paid - refunded})`,
        );
      const payment = pays[0];
      if (!payment) throw ProblemException.unprocessable('No captured payment to refund');
      const [r] = await tx
        .insert(refunds)
        .values({ paymentId: payment.id, orderId, amountMinor, reason, actor })
        .returning();
      await tx
        .update(payments)
        .set({ status: refunded + amountMinor >= paid ? 'refunded' : 'partially_refunded' })
        .where(eq(payments.id, payment.id));
      if (r)
        await publishEvent(tx, 'payments.refund_issued', orderId, {
          orderId,
          refundId: r.id,
          amountMinor,
        });
      await this.audit.record(tx, {
        actor,
        action: 'payment.refunded',
        entity: 'order',
        entityId: orderId,
        diff: { amountMinor, reason },
      });
      return r;
    });
  }

  async productionQueue() {
    return this.db
      .select({
        lineId: orderLines.id,
        orderId: orders.id,
        number: orders.number,
        name: orderLines.name,
        sku: orderLines.sku,
        scaleMm: orderLines.scaleMm,
        finish: orderLines.finish,
        quantity: orderLines.quantity,
        status: orderLines.status,
        availability: orderLines.availability,
        editionNumber: orderLines.editionNumber,
        createdAt: orders.createdAt,
        etaTo: orders.etaTo,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(inArray(orderLines.status, PRODUCTION_STATUSES))
      .orderBy(asc(orders.createdAt))
      .limit(500);
  }

  // ==================================================================== returns
  async listWithdrawals() {
    return this.db
      .select({
        id: withdrawals.id,
        orderId: withdrawals.orderId,
        number: orders.number,
        name: withdrawals.name,
        email: withdrawals.email,
        reason: withdrawals.reason,
        lineIds: withdrawals.lineIds,
        status: withdrawals.status,
        statementAt: withdrawals.statementAt,
      })
      .from(withdrawals)
      .innerJoin(orders, eq(orders.id, withdrawals.orderId))
      .orderBy(desc(withdrawals.statementAt))
      .limit(200);
  }

  /** Goods came back: lines -> returned, units back to stock with reason "returned". */
  async receiveWithdrawal(id: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [w] = await tx.select().from(withdrawals).where(eq(withdrawals.id, id)).limit(1);
      if (!w || w.status !== 'received')
        throw ProblemException.conflict('Withdrawal already processed');
      const lines = await tx
        .select()
        .from(orderLines)
        .where(and(inArray(orderLines.id, w.lineIds), eq(orderLines.status, 'return_requested')));
      for (const l of lines) {
        await this.shop.moveLine(tx, l.id, w.orderId, 'return_requested', 'returned', actor);
        const [lvl] = await tx
          .update(inventoryLevels)
          .set({ onHand: sql`${inventoryLevels.onHand} + ${l.quantity}` })
          .where(eq(inventoryLevels.variantId, l.variantId))
          .returning({ onHand: inventoryLevels.onHand });
        if (lvl)
          await tx.insert(stockMovements).values({
            variantId: l.variantId,
            delta: l.quantity,
            onHandAfter: lvl.onHand,
            reason: 'returned',
            actor,
            reference: w.id,
          });
      }
      await tx.update(withdrawals).set({ status: 'goods_received' }).where(eq(withdrawals.id, id));
      await this.shop.refreshOrderStatus(tx, w.orderId);
      await this.audit.record(tx, {
        actor,
        action: 'withdrawal.goods_received',
        entity: 'order',
        entityId: w.orderId,
        diff: { withdrawalId: id },
      });
    });
  }

  async listClaims() {
    return this.db
      .select({
        id: claims.id,
        orderId: claims.orderId,
        number: orders.number,
        email: orders.email,
        lineId: claims.lineId,
        kind: claims.kind,
        description: claims.description,
        photos: claims.photos,
        riskScore: claims.riskScore,
        status: claims.status,
        resolution: claims.resolution,
        createdAt: claims.createdAt,
        line: orderLines.name,
        sku: orderLines.sku,
      })
      .from(claims)
      .innerJoin(orders, eq(orders.id, claims.orderId))
      .innerJoin(orderLines, eq(orderLines.id, claims.lineId))
      .orderBy(desc(claims.createdAt))
      .limit(200);
  }

  /** A human always decides (MASTER_PROMPT evidence rule 6). */
  async decideClaim(
    id: string,
    decision: 'approved' | 'rejected',
    resolution: string,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(claims)
        .set({ status: decision, resolution, decidedBy: actor, decidedAt: new Date() })
        .where(and(eq(claims.id, id), eq(claims.status, 'submitted')))
        .returning();
      if (updated.length === 0) throw ProblemException.conflict('Claim already decided');
      await this.audit.record(tx, {
        actor,
        action: `claim.${decision}`,
        entity: 'claim',
        entityId: id,
        diff: { resolution },
      });
    });
  }

  // ==================================================================== support
  async listTickets(status?: string) {
    return this.db
      .select()
      .from(tickets)
      .where(status ? eq(tickets.status, status) : undefined)
      .orderBy(asc(tickets.slaDueAt))
      .limit(300);
  }

  async ticket(id: string) {
    const [t] = await this.db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
    if (!t) throw ProblemException.notFound('Ticket not found');
    const [messages, order] = await Promise.all([
      this.db
        .select()
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketId, id))
        .orderBy(asc(ticketMessages.createdAt)),
      t.orderId
        ? this.db
            .select({ id: orders.id, number: orders.number, status: orders.status })
            .from(orders)
            .where(eq(orders.id, t.orderId))
            .limit(1)
        : Promise.resolve([]),
    ]);
    const history = await this.db
      .select({
        id: orders.id,
        number: orders.number,
        status: orders.status,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.email, t.email))
      .orderBy(desc(orders.createdAt))
      .limit(10);
    return { ...t, messages, order: order[0] ?? null, customerOrders: history };
  }

  async replyTicket(id: string, body: string, status: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(tickets)
        .set({ status })
        .where(eq(tickets.id, id))
        .returning();
      if (updated.length === 0) throw ProblemException.notFound('Ticket not found');
      await tx
        .insert(ticketMessages)
        .values({ ticketId: id, author: 'staff', authorName: actor, body });
      await publishEvent(tx, 'support.ticket_replied', id, { ticketId: id });
      await this.audit.record(tx, {
        actor,
        action: 'ticket.replied',
        entity: 'ticket',
        entityId: id,
        diff: { status },
      });
    });
  }

  // ================================================================== customers
  async listCustomers(q?: string) {
    return this.db
      .select({
        email: orders.email,
        orders: sql<number>`count(*)::int`,
        totalMinor: sql<number>`sum(${orders.totalMinor})::bigint`.mapWith(Number),
        currency: sql<string>`min(${orders.currency})`,
        lastOrderAt: sql<string>`max(${orders.createdAt})`,
        account: sql<boolean>`exists(select 1 from customers c where c.email = ${orders.email})`,
        marketing: sql<boolean>`bool_or((${orders.consents}->>'marketing')::boolean)`,
      })
      .from(orders)
      .where(q ? ilike(orders.email, `%${q}%`) : undefined)
      .groupBy(orders.email)
      .orderBy(desc(sql`max(${orders.createdAt})`))
      .limit(300);
  }

  async accountsCount(): Promise<number> {
    return this.db.$count(customers);
  }

  // ==================================================================== coupons
  listCoupons() {
    return this.db.select().from(coupons).orderBy(desc(coupons.createdAt)).limit(300);
  }

  async upsertCoupon(
    input: {
      code: string;
      kind: string;
      value: number;
      currency: string | null;
      minSubtotalMinor: number | null;
      startsAt: string | null;
      endsAt: string | null;
      usageLimit: number | null;
      active: boolean;
      description: string;
    },
    actor: string,
  ): Promise<void> {
    const values = {
      ...input,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    };
    await this.db.transaction(async (tx) => {
      await tx
        .insert(coupons)
        .values(values)
        .onConflictDoUpdate({ target: coupons.code, set: values });
      await this.audit.record(tx, {
        actor,
        action: 'coupon.saved',
        entity: 'coupon',
        entityId: input.code,
        diff: input,
      });
    });
  }

  // ================================================================ costs/finance
  async costs() {
    const rows = await this.db
      .select({
        variantId: variants.id,
        productId: products.id,
        sku: variants.sku,
        name: productTranslations.name,
        scaleMm: variants.scaleMm,
        finish: variants.finish,
        pricePln: variantPrices.amountMinor,
        cost: variantCosts,
        onHand: inventoryLevels.onHand,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .leftJoin(
        variantPrices,
        and(eq(variantPrices.variantId, variants.id), eq(variantPrices.currency, 'PLN')),
      )
      .leftJoin(variantCosts, eq(variantCosts.variantId, variants.id))
      .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .orderBy(asc(variants.sku))
      .limit(2000);
    return rows.map((r) => {
      const unit = r.cost ? unitCostMinor(r.cost) : null;
      const net = r.pricePln === null ? null : Math.round((r.pricePln * 10000) / 12300);
      return {
        ...r,
        unitCostMinor: unit,
        netPriceMinor: net,
        marginMinor: unit !== null && net !== null ? net - unit : null,
        marginPct: unit !== null && net ? Math.round(((net - unit) / net) * 1000) / 10 : null,
        stockValueMinor: unit !== null ? unit * (r.onHand ?? 0) : null,
      };
    });
  }

  async setCost(variantId: string, input: VariantCostInput, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(variantCosts)
        .values({ variantId, ...input })
        .onConflictDoUpdate({
          target: variantCosts.variantId,
          set: { ...input, updatedAt: new Date() },
        });
      await this.audit.record(tx, {
        actor,
        action: 'cost.saved',
        entity: 'variant',
        entityId: variantId,
        diff: input,
      });
    });
  }

  /** Monthly accountant pack data (MASTER_PROMPT <finance>): sales by currency/country/VAT rate. */
  async financeReport(month: string) {
    const from = new Date(`${month}-01T00:00:00Z`);
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
    const paidWhere = and(gte(orders.paidAt, from), lt(orders.paidAt, to));
    const [byCurrency, byRate, refundRows, codRows, orderRows, packaging] = await Promise.all([
      this.db
        .select({
          currency: orders.currency,
          country: orders.countryCode,
          orders: sql<number>`count(*)::int`,
          grossMinor: sql<number>`sum(${orders.totalMinor})::bigint`.mapWith(Number),
          vatMinor: sql<number>`sum(${orders.vatMinor})::bigint`.mapWith(Number),
          shippingMinor:
            sql<number>`sum(${orders.shippingMinor} + ${orders.codFeeMinor})::bigint`.mapWith(
              Number,
            ),
        })
        .from(orders)
        .where(paidWhere)
        .groupBy(orders.currency, orders.countryCode),
      this.db
        .select({
          currency: orders.currency,
          rateBp: orderLines.vatRateBp,
          grossMinor: sql<number>`sum(${orderLines.totalMinor})::bigint`.mapWith(Number),
          vatMinor: sql<number>`sum(${orderLines.vatMinor})::bigint`.mapWith(Number),
        })
        .from(orderLines)
        .innerJoin(orders, eq(orders.id, orderLines.orderId))
        .where(and(paidWhere, sql`${orderLines.status} <> 'cancelled'`))
        .groupBy(orders.currency, orderLines.vatRateBp),
      this.db
        .select({
          number: orders.number,
          amountMinor: refunds.amountMinor,
          currency: orders.currency,
          reason: refunds.reason,
          createdAt: refunds.createdAt,
        })
        .from(refunds)
        .innerJoin(orders, eq(orders.id, refunds.orderId))
        .where(and(gte(refunds.createdAt, from), lt(refunds.createdAt, to))),
      this.db
        .select({
          number: orders.number,
          amountMinor: payments.amountMinor,
          status: payments.status,
        })
        .from(payments)
        .innerJoin(orders, eq(orders.id, payments.orderId))
        .where(
          and(eq(payments.provider, 'cod'), gte(orders.createdAt, from), lt(orders.createdAt, to)),
        ),
      this.db
        .select({
          number: orders.number,
          paidAt: orders.paidAt,
          email: orders.email,
          country: orders.countryCode,
          currency: orders.currency,
          totalMinor: orders.totalMinor,
          vatMinor: orders.vatMinor,
          paymentMethod: orders.paymentMethod,
          status: orders.status,
        })
        .from(orders)
        .where(paidWhere)
        .orderBy(asc(orders.paidAt)),
      this.db
        .select({
          country: sql<string>`${shipments.packaging}->>'country'`,
          materials: sql<Record<string, number> | null>`${shipments.packaging}->'materials'`,
          weight: shipments.weightGrams,
        })
        .from(shipments)
        .where(and(gte(shipments.createdAt, from), lt(shipments.createdAt, to))),
    ]);
    const epr: Record<string, Record<string, number>> = {};
    for (const p of packaging) {
      const c = p.country || 'PL';
      epr[c] ??= {};
      for (const [m, g] of Object.entries(p.materials ?? {})) epr[c][m] = (epr[c][m] ?? 0) + g;
    }
    return {
      month,
      byCurrency,
      byRate,
      refunds: refundRows,
      cod: codRows,
      orders: orderRows,
      packagingByCountry: epr,
    };
  }
}
