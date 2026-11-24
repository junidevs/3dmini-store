import {
  type Currency,
  type LineStatus,
  PRODUCT_CSV_HEADER,
  type PrintJobStatus,
  type ProductCsvRow,
  canMovePrintJob,
  packagingGrams,
  parseCsv,
  payoutRowsFromCsv,
  productCsvRowSchema,
  reconcile,
  toCsv,
  unitCostMinor,
} from '@3dmini/contracts';
import {
  type DbHandle,
  adminTasks,
  cannedReplies,
  categories,
  costEntries,
  coupons,
  eprRegistrations,
  inventoryLevels,
  orderLines,
  orders,
  packagingItems,
  payments,
  payoutItems,
  payouts,
  printJobs,
  printers,
  productTranslations,
  products,
  publishEvent,
  refunds,
  resins,
  shipments,
  stockAlerts,
  variantCosts,
  variantPrices,
  variants,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ShopService } from '../shop/shop.service.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { AdminOpsService } from './admin-ops.service.js';

type Tx = Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0];

const SCHEDULED_JOBS = [
  {
    name: 'inventory.sweep-reservations',
    cron: '* * * * *',
    label: 'Zwalnianie wygasłych rezerwacji',
  },
  { name: 'catalog.stock-alerts', cron: '*/5 * * * *', label: 'Powiadomienia o dostępności' },
  { name: 'compliance.epr-check', cron: '30 6 * * *', label: 'Kontrola rejestracji EPR' },
  { name: 'finance.cost-report', cron: '0 7 * * 1', label: 'Tygodniowy raport kosztów' },
  { name: 'system.cleanup', cron: '17 3 * * *', label: 'Sprzątanie (outbox, klucze, linki)' },
  { name: 'finance.accountant-pack', cron: '0 6 1 * *', label: 'Paczka dla księgowej' },
] as const;

/**
 * Launch-completion back office (S7-S10, ADR-0026): admin tasks, canned replies, production
 * catalogs + print queue, packaging + EPR, pack-out capture, reconciliation, cost dashboard,
 * stock valuation, schedules overview, stock alerts, product CSV import/export.
 */
@Injectable()
export class AdminLaunchService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ShopService) private readonly shop: ShopService,
    @Inject(AdminOpsService) private readonly ops: AdminOpsService,
    @Inject(AdminCatalogService) private readonly catalog: AdminCatalogService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  private async task(
    tx: Tx,
    kind: string,
    dedupeKey: string,
    title: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await tx.insert(adminTasks).values({ kind, dedupeKey, title, details }).onConflictDoNothing();
  }

  // ======================================================================= tasks
  tasks(status: 'open' | 'done') {
    return this.db
      .select()
      .from(adminTasks)
      .where(eq(adminTasks.status, status))
      .orderBy(status === 'open' ? asc(adminTasks.createdAt) : desc(adminTasks.resolvedAt))
      .limit(200);
  }

  async openTasksCount(): Promise<number> {
    const [r] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(adminTasks)
      .where(eq(adminTasks.status, 'open'));
    return r?.n ?? 0;
  }

  async resolveTask(id: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const done = await tx
        .update(adminTasks)
        .set({ status: 'done', resolvedAt: new Date(), resolvedBy: actor })
        .where(and(eq(adminTasks.id, id), eq(adminTasks.status, 'open')))
        .returning({ id: adminTasks.id, kind: adminTasks.kind });
      if (done.length === 0) throw ProblemException.notFound('Task not found or already done');
      await this.audit.record(tx, { actor, action: 'task.resolved', entity: 'task', entityId: id });
    });
  }

  // ============================================================== canned replies
  cannedReplies() {
    return this.db.select().from(cannedReplies).orderBy(asc(cannedReplies.title)).limit(200);
  }

  async saveCannedReply(id: string | null, input: { title: string; body: string }, actor: string) {
    await this.db.transaction(async (tx) => {
      if (id) {
        const u = await tx
          .update(cannedReplies)
          .set(input)
          .where(eq(cannedReplies.id, id))
          .returning();
        if (u.length === 0) throw ProblemException.notFound('Reply not found');
      } else await tx.insert(cannedReplies).values(input);
      await this.audit.record(tx, {
        actor,
        action: id ? 'canned_reply.updated' : 'canned_reply.created',
        entity: 'canned_reply',
        entityId: id,
        diff: { title: input.title },
      });
    });
  }

  async deleteCannedReply(id: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(cannedReplies).where(eq(cannedReplies.id, id));
      await this.audit.record(tx, {
        actor,
        action: 'canned_reply.deleted',
        entity: 'canned_reply',
        entityId: id,
      });
    });
  }

  // ==================================================================== printers
  printers() {
    return this.db.select().from(printers).orderBy(asc(printers.name));
  }

  async savePrinter(
    id: string | null,
    input: typeof printers.$inferInsert,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (id) {
        const u = await tx.update(printers).set(input).where(eq(printers.id, id)).returning();
        if (u.length === 0) throw ProblemException.notFound('Printer not found');
      } else await tx.insert(printers).values(input);
      await this.audit.record(tx, {
        actor,
        action: id ? 'printer.updated' : 'printer.created',
        entity: 'printer',
        entityId: id,
        diff: input,
      });
    });
  }

  resins() {
    return this.db.select().from(resins).orderBy(asc(resins.brand), asc(resins.name));
  }

  async saveResin(
    id: string | null,
    input: typeof resins.$inferInsert,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (id) {
        const u = await tx.update(resins).set(input).where(eq(resins.id, id)).returning();
        if (u.length === 0) throw ProblemException.notFound('Resin not found');
      } else await tx.insert(resins).values(input);
      await this.audit.record(tx, {
        actor,
        action: id ? 'resin.updated' : 'resin.created',
        entity: 'resin',
        entityId: id,
        diff: input,
      });
    });
  }

  // ================================================================== print queue
  async printQueue() {
    const jobs = await this.db
      .select({
        id: printJobs.id,
        number: printJobs.number,
        status: printJobs.status,
        lineIds: printJobs.lineIds,
        resinMl: printJobs.resinMl,
        failureReason: printJobs.failureReason,
        createdAt: printJobs.createdAt,
        startedAt: printJobs.startedAt,
        finishedAt: printJobs.finishedAt,
        printer: printers.name,
        resin: sql<string | null>`${resins.brand} || ' ' || ${resins.name}`,
      })
      .from(printJobs)
      .leftJoin(printers, eq(printers.id, printJobs.printerId))
      .leftJoin(resins, eq(resins.id, printJobs.resinId))
      .where(
        sql`${printJobs.status} <> 'qa_passed' or ${printJobs.finishedAt} > now() - interval '7 days'`,
      )
      .orderBy(asc(printJobs.createdAt))
      .limit(200);
    const lineIds = [...new Set(jobs.flatMap((j) => j.lineIds))];
    const lines = lineIds.length
      ? await this.db
          .select({
            id: orderLines.id,
            name: orderLines.name,
            sku: orderLines.sku,
            quantity: orderLines.quantity,
            status: orderLines.status,
            number: orders.number,
          })
          .from(orderLines)
          .innerJoin(orders, eq(orders.id, orderLines.orderId))
          .where(inArray(orderLines.id, lineIds))
      : [];
    // Lines that still need printing and are not on an open job yet.
    const busy = new Set(
      jobs.filter((j) => !['qa_passed', 'failed'].includes(j.status)).flatMap((j) => j.lineIds),
    );
    const waiting = await this.db
      .select({
        id: orderLines.id,
        name: orderLines.name,
        sku: orderLines.sku,
        quantity: orderLines.quantity,
        status: orderLines.status,
        number: orders.number,
        resinMl: variantCosts.resinMl,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .leftJoin(variantCosts, eq(variantCosts.variantId, orderLines.variantId))
      .where(
        and(
          inArray(orderLines.status, ['paid', 'backordered', 'in_production']),
          sql`${orderLines.availability} <> 'in_stock' or ${orderLines.status} = 'backordered'`,
        ),
      )
      .orderBy(asc(orders.createdAt))
      .limit(300);
    return {
      jobs: jobs.map((j) => ({ ...j, lines: lines.filter((l) => j.lineIds.includes(l.id)) })),
      waiting: waiting.filter((l) => !busy.has(l.id)),
    };
  }

  async createPrintJob(
    input: { printerId: string | null; resinId: string | null; lineIds: string[]; resinMl: number },
    actor: string,
  ) {
    return this.db.transaction(async (tx) => {
      const found = await tx
        .select({ id: orderLines.id })
        .from(orderLines)
        .where(inArray(orderLines.id, input.lineIds));
      if (found.length !== new Set(input.lineIds).size)
        throw ProblemException.unprocessable('Unknown order line');
      const [job] = await tx.insert(printJobs).values(input).returning();
      await this.audit.record(tx, {
        actor,
        action: 'print_job.created',
        entity: 'print_job',
        entityId: job?.id ?? null,
        diff: input,
      });
      return job;
    });
  }

  /**
   * Print job flow (queued -> printing -> washed -> cured -> qa_passed; any -> failed -> queued).
   * Starting a job moves paid lines to in_production; resin is consumed when the plate leaves
   * the printer (washed or failed); a low resin level raises an admin task.
   */
  async movePrintJob(
    id: string,
    to: PrintJobStatus,
    failureReason: string | undefined,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const locked = await tx.execute<{ status: string }>(
        sql`select status from print_jobs where id = ${id} for update`,
      );
      const [job] = await tx.select().from(printJobs).where(eq(printJobs.id, id)).limit(1);
      if (!job || !locked.rows[0]) throw ProblemException.notFound('Print job not found');
      const from = job.status as PrintJobStatus;
      if (!canMovePrintJob(from, to))
        throw ProblemException.unprocessable(`Illegal print job transition ${from} -> ${to}`);
      if (to === 'failed' && !failureReason)
        throw ProblemException.validation([{ path: 'failureReason', message: 'required' }]);
      await tx
        .update(printJobs)
        .set({
          status: to,
          failureReason:
            to === 'failed' ? (failureReason ?? null) : to === 'queued' ? null : job.failureReason,
          startedAt: to === 'printing' ? new Date() : job.startedAt,
          finishedAt: to === 'qa_passed' ? new Date() : job.finishedAt,
        })
        .where(eq(printJobs.id, id));
      if (to === 'printing') {
        const lines = await tx
          .select()
          .from(orderLines)
          .where(
            and(
              inArray(orderLines.id, job.lineIds),
              inArray(orderLines.status, ['paid', 'backordered']),
            ),
          );
        for (const l of lines) {
          await this.shop.moveLine(
            tx,
            l.id,
            l.orderId,
            l.status as LineStatus,
            'in_production',
            actor,
            `print job #${job.number}`,
          );
          await this.shop.refreshOrderStatus(tx, l.orderId);
        }
      }
      if (
        (to === 'washed' || (to === 'failed' && from === 'printing')) &&
        job.resinId &&
        job.resinMl > 0
      ) {
        const [r] = await tx
          .update(resins)
          .set({ stockMl: sql`greatest(0, ${resins.stockMl} - ${job.resinMl})` })
          .where(eq(resins.id, job.resinId))
          .returning();
        if (r && r.stockMl <= r.lowStockMl)
          await this.task(
            tx,
            'low_resin',
            `low_resin:${r.id}:${new Date().toISOString().slice(0, 10)}`,
            `Mało żywicy: ${r.brand} ${r.name} (${r.stockMl} ml)`,
            { resinId: r.id, stockMl: r.stockMl, buyUrl: r.buyUrl },
          );
      }
      await this.audit.record(tx, {
        actor,
        action: 'print_job.moved',
        entity: 'print_job',
        entityId: id,
        diff: { from, to, failureReason },
      });
    });
  }

  // ============================================================ packaging and EPR
  packaging() {
    return this.db.select().from(packagingItems).orderBy(asc(packagingItems.name));
  }

  async savePackaging(
    id: string | null,
    input: typeof packagingItems.$inferInsert,
    actor: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (id) {
        const u = await tx
          .update(packagingItems)
          .set(input)
          .where(eq(packagingItems.id, id))
          .returning();
        if (u.length === 0) throw ProblemException.notFound('Packaging item not found');
      } else await tx.insert(packagingItems).values(input);
      await this.audit.record(tx, {
        actor,
        action: id ? 'packaging.updated' : 'packaging.created',
        entity: 'packaging',
        entityId: id,
        diff: input,
      });
    });
  }

  async epr() {
    const regs = await this.db
      .select()
      .from(eprRegistrations)
      .orderBy(asc(eprRegistrations.countryCode));
    // Countries we shipped to in the last 12 months - each needs a valid EPR registration.
    const shipped = await this.db
      .selectDistinct({ country: orders.countryCode })
      .from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(gte(shipments.createdAt, sql`now() - interval '12 months'`));
    const today = new Date().toISOString().slice(0, 10);
    const valid = new Set(
      regs.filter((r) => r.validUntil === null || r.validUntil >= today).map((r) => r.countryCode),
    );
    return {
      registrations: regs,
      missing: shipped.map((s) => s.country).filter((c) => !valid.has(c)),
    };
  }

  async saveEpr(input: typeof eprRegistrations.$inferInsert, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(eprRegistrations)
        .values(input)
        .onConflictDoUpdate({
          target: eprRegistrations.countryCode,
          set: { ...input, updatedAt: new Date() },
        });
      await this.audit.record(tx, {
        actor,
        action: 'epr.saved',
        entity: 'epr',
        entityId: input.countryCode,
        diff: input,
      });
    });
  }

  async deleteEpr(country: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(eprRegistrations).where(eq(eprRegistrations.countryCode, country));
      await this.audit.record(tx, {
        actor,
        action: 'epr.deleted',
        entity: 'epr',
        entityId: country,
      });
    });
  }

  /** Pack-out: packaging items from the catalog -> grams per material on the shipment (EPR). */
  async packOut(
    orderId: string,
    input: {
      weightGrams: number;
      items: { id: string; quantity: number }[];
      packaging?: string | undefined;
    },
    actor: string,
  ) {
    let spec = input.packaging ?? '';
    if (input.items.length > 0) {
      const rows = await this.db
        .select()
        .from(packagingItems)
        .where(
          inArray(
            packagingItems.id,
            input.items.map((i) => i.id),
          ),
        );
      if (rows.length !== new Set(input.items.map((i) => i.id)).size)
        throw ProblemException.unprocessable('Unknown packaging item');
      const grams = packagingGrams(
        input.items.map((i) => {
          const r = rows.find((x) => x.id === i.id);
          return {
            material: r?.material ?? 'other',
            weightGrams: r?.weightGrams ?? 0,
            quantity: i.quantity,
          };
        }),
      );
      spec = Object.entries(grams)
        .map(([m, g]) => `${m}:${g}`)
        .join(', ');
    }
    const s = await this.ops.createShipment(
      orderId,
      { weightGrams: input.weightGrams, packaging: spec },
      actor,
    );
    if (s) {
      const [o] = await this.db
        .select({ total: orders.totalMinor })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      // Every parcel is insured by the shop at the order value (no paid upsell, art. 548 KC).
      await this.db
        .update(shipments)
        .set({ insuredValueMinor: o?.total ?? null })
        .where(eq(shipments.id, s.id));
    }
    return s;
  }

  async addPackoutPhoto(shipmentId: string, key: string): Promise<number> {
    const [s] = await this.db
      .update(shipments)
      .set({ packoutPhotos: sql`${shipments.packoutPhotos} || ${JSON.stringify([key])}::jsonb` })
      .where(
        and(eq(shipments.id, shipmentId), sql`jsonb_array_length(${shipments.packoutPhotos}) < 6`),
      )
      .returning({ photos: shipments.packoutPhotos });
    if (!s) throw ProblemException.unprocessable('Shipment not found or 6 photos already');
    return s.photos.length;
  }

  // ============================================================== reconciliation
  payoutsList() {
    return this.db
      .select({
        id: payouts.id,
        provider: payouts.provider,
        reference: payouts.reference,
        currency: payouts.currency,
        amountMinor: payouts.amountMinor,
        feeMinor: payouts.feeMinor,
        paidOn: payouts.paidOn,
        status: payouts.status,
        items: sql<number>`(select count(*)::int from payout_items pi where pi.payout_id = ${payouts.id})`,
        unmatched: sql<number>`(select count(*)::int from payout_items pi where pi.payout_id = ${payouts.id} and not pi.matched)`,
      })
      .from(payouts)
      .orderBy(desc(payouts.paidOn))
      .limit(100);
  }

  payoutItems(id: string) {
    return this.db.select().from(payoutItems).where(eq(payoutItems.payoutId, id)).limit(5000);
  }

  /**
   * Imports a payout report (Stripe payout CSV or carrier COD report, normalised columns:
   * order_number,type,gross,fee) and matches every row against what the shop expects.
   * Mismatches become admin tasks (MASTER_PROMPT <finance>).
   */
  async importPayout(
    input: {
      provider: 'stripe' | 'cod' | 'simulator';
      reference: string;
      paidOn: string;
      feeMinor: number;
      csv: string;
    },
    actor: string,
  ) {
    let rows;
    try {
      rows = payoutRowsFromCsv(input.csv);
    } catch (e) {
      throw ProblemException.unprocessable(e instanceof Error ? e.message : 'Invalid CSV');
    }
    if (rows.length === 0) throw ProblemException.unprocessable('CSV has no rows');
    const numbers = [...new Set(rows.map((r) => r.orderNumber))];
    const orderRows = await this.db
      .select({ id: orders.id, number: orders.number, currency: orders.currency })
      .from(orders)
      .where(inArray(orders.number, numbers));
    const ids = orderRows.map((o) => o.id);
    const [paid, refunded] = ids.length
      ? await Promise.all([
          this.db
            .select({
              orderId: payments.orderId,
              n: sql<number>`sum(${payments.amountMinor})::bigint`.mapWith(Number),
              id: sql<string>`min(${payments.id}::text)`,
            })
            .from(payments)
            .where(
              and(
                inArray(payments.orderId, ids),
                inArray(payments.status, ['succeeded', 'partially_refunded', 'refunded']),
              ),
            )
            .groupBy(payments.orderId),
          this.db
            .select({
              orderId: refunds.orderId,
              n: sql<number>`sum(${refunds.amountMinor})::bigint`.mapWith(Number),
            })
            .from(refunds)
            .where(inArray(refunds.orderId, ids))
            .groupBy(refunds.orderId),
        ])
      : [[], []];
    const expected = new Map(
      orderRows
        .filter((o) => paid.some((p) => p.orderId === o.id))
        .map((o) => [
          o.number,
          {
            paidMinor: paid.find((p) => p.orderId === o.id)?.n ?? 0,
            refundedMinor: refunded.find((r) => r.orderId === o.id)?.n ?? 0,
          },
        ]),
    );
    const result = reconcile(rows, expected);
    const currency = (orderRows[0]?.currency ?? 'PLN') as Currency;
    return this.db.transaction(async (tx) => {
      const [p] = await tx
        .insert(payouts)
        .values({
          provider: input.provider,
          reference: input.reference,
          currency,
          amountMinor: rows.reduce((a, r) => a + r.grossMinor - r.feeMinor, 0) - input.feeMinor,
          feeMinor: input.feeMinor + rows.reduce((a, r) => a + r.feeMinor, 0),
          paidOn: input.paidOn,
          status: result.mismatches.length ? 'mismatch' : 'matched',
        })
        .onConflictDoNothing()
        .returning();
      if (!p) throw ProblemException.conflict('This payout was already imported');
      const mismatched = new Set(result.mismatches.map((m) => m.orderNumber));
      await tx.insert(payoutItems).values(
        rows.map((r) => {
          const o = orderRows.find((x) => x.number === r.orderNumber);
          const pay = o ? paid.find((x) => x.orderId === o.id) : undefined;
          return {
            payoutId: p.id,
            orderNumber: r.orderNumber,
            paymentId: pay?.id ?? null,
            kind: r.kind,
            grossMinor: r.grossMinor,
            feeMinor: r.feeMinor,
            matched:
              !mismatched.has(r.orderNumber) ||
              result.matched.some((m) => m.orderNumber === r.orderNumber && m.kind === r.kind),
          };
        }),
      );
      for (const m of result.mismatches)
        await this.task(
          tx,
          'reconciliation',
          `recon:${p.id}:${m.orderNumber}:${m.reason}`,
          `Uzgodnienie ${input.reference}: ${m.orderNumber} - ${m.reason}`,
          { payoutId: p.id, ...m },
        );
      await this.audit.record(tx, {
        actor,
        action: 'payout.imported',
        entity: 'payout',
        entityId: p.id,
        diff: {
          reference: input.reference,
          rows: rows.length,
          mismatches: result.mismatches.length,
        },
      });
      return {
        id: p.id,
        rows: rows.length,
        matched: result.matched.length,
        mismatches: result.mismatches,
      };
    });
  }

  // ============================================================== cost dashboard
  async costDashboard() {
    const entries = await this.db
      .select()
      .from(costEntries)
      .where(gte(costEntries.month, sql`to_char(now() - interval '11 months', 'YYYY-MM')`))
      .orderBy(desc(costEntries.month), asc(costEntries.service));
    const cap = this.settings.get('finance.monthly_budget_cap');
    const months = [...new Set(entries.map((e) => e.month))];
    return {
      cap,
      entries,
      months: months.map((m) => {
        const totals: Partial<Record<Currency, number>> = {};
        for (const e of entries.filter((x) => x.month === m)) {
          const c = e.currency as Currency;
          totals[c] = (totals[c] ?? 0) + e.amountMinor;
        }
        return {
          month: m,
          totals,
          usedPct: Object.fromEntries(
            Object.entries(totals).map(([c, v]) => {
              const limit = cap[c as Currency];
              return [c, limit ? Math.round((v / limit) * 100) : null];
            }),
          ),
        };
      }),
    };
  }

  async saveCost(input: typeof costEntries.$inferInsert, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(costEntries)
        .values(input)
        .onConflictDoUpdate({
          target: [costEntries.month, costEntries.service],
          set: {
            amountMinor: input.amountMinor,
            currency: input.currency,
            note: input.note,
            updatedAt: new Date(),
          },
        });
      await this.audit.record(tx, {
        actor,
        action: 'cost_entry.saved',
        entity: 'cost',
        entityId: `${input.month}:${input.service}`,
        diff: input,
      });
    });
  }

  async deleteCost(month: string, service: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(costEntries)
        .where(and(eq(costEntries.month, month), eq(costEntries.service, service)));
      await this.audit.record(tx, {
        actor,
        action: 'cost_entry.deleted',
        entity: 'cost',
        entityId: `${month}:${service}`,
      });
    });
  }

  /** Internal stock valuation (qty x unit cost) - owner only, not an accounting document. */
  async stockValuation() {
    const rows = await this.db
      .select({
        variantId: variants.id,
        sku: variants.sku,
        name: productTranslations.name,
        onHand: inventoryLevels.onHand,
        cost: variantCosts,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .innerJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .leftJoin(variantCosts, eq(variantCosts.variantId, variants.id))
      .where(sql`${inventoryLevels.onHand} > 0`)
      .orderBy(asc(variants.sku))
      .limit(2000);
    const items = rows.map((r) => {
      const unit = r.cost ? unitCostMinor(r.cost) : null;
      return {
        variantId: r.variantId,
        sku: r.sku,
        name: r.name,
        onHand: r.onHand,
        unitCostMinor: unit,
        valueMinor: unit === null ? null : unit * r.onHand,
      };
    });
    return {
      items,
      totalMinor: items.reduce((a, i) => a + (i.valueMinor ?? 0), 0),
      missingCosts: items.filter((i) => i.unitCostMinor === null).length,
    };
  }

  // ================================================================== schedules
  async schedules() {
    const [productWindows, categoryWindows, couponWindows] = await Promise.all([
      this.db
        .select({
          id: products.id,
          name: productTranslations.name,
          type: products.productType,
          publishAt: products.publishAt,
          unpublishAt: products.unpublishAt,
          status: products.status,
        })
        .from(products)
        .innerJoin(
          productTranslations,
          and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
        )
        .where(
          sql`(${products.publishAt} > now() - interval '1 day') or (${products.unpublishAt} > now())`,
        )
        .orderBy(asc(products.publishAt))
        .limit(200),
      this.db
        .select({
          id: categories.id,
          key: categories.slug,
          publishAt: categories.publishAt,
          unpublishAt: categories.unpublishAt,
        })
        .from(categories)
        .where(
          sql`(${categories.publishAt} > now() - interval '1 day') or (${categories.unpublishAt} > now())`,
        )
        .limit(100),
      this.db
        .select({
          code: coupons.code,
          startsAt: coupons.startsAt,
          endsAt: coupons.endsAt,
          active: coupons.active,
        })
        .from(coupons)
        .where(sql`(${coupons.startsAt} > now()) or (${coupons.endsAt} > now())`)
        .limit(100),
    ]);
    let lastRuns: { name: string; last: Date | null; state: string | null }[] = [];
    try {
      const r = await this.db.execute<{
        name: string;
        last: Date | null;
        state: string | null;
      }>(sql`
        select name, max(completed_on) as last,
          (array_agg(state order by created_on desc))[1]::text as state
        from pgboss.job where name in (${sql.join(
          SCHEDULED_JOBS.map((j) => sql`${j.name}`),
          sql`, `,
        )})
        group by name`);
      lastRuns = r.rows;
    } catch {
      lastRuns = []; // pg-boss schema not reachable from this role - show the plan only.
    }
    return {
      jobs: SCHEDULED_JOBS.map((j) => ({
        ...j,
        ...(lastRuns.find((r) => r.name === j.name) ?? { last: null, state: null }),
      })),
      products: productWindows,
      categories: categoryWindows,
      coupons: couponWindows,
    };
  }

  // ================================================================ stock alerts
  stockAlertsSummary() {
    return this.db
      .select({
        productId: stockAlerts.productId,
        name: productTranslations.name,
        kind: stockAlerts.kind,
        waiting: sql<number>`count(*) filter (where ${stockAlerts.notifiedAt} is null)::int`,
        notified: sql<number>`count(*) filter (where ${stockAlerts.notifiedAt} is not null)::int`,
        oldest: sql<Date | null>`min(${stockAlerts.createdAt}) filter (where ${stockAlerts.notifiedAt} is null)`,
      })
      .from(stockAlerts)
      .innerJoin(
        productTranslations,
        and(
          eq(productTranslations.productId, stockAlerts.productId),
          eq(productTranslations.locale, 'pl'),
        ),
      )
      .groupBy(stockAlerts.productId, productTranslations.name, stockAlerts.kind)
      .orderBy(desc(sql`count(*)`))
      .limit(200);
  }

  /** Drop opens: notify the whole waitlist now (normally the worker does it on availability). */
  async releaseWaitlist(productId: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await publishEvent(tx, 'catalog.back_in_stock', productId, { productId });
      await this.audit.record(tx, {
        actor,
        action: 'waitlist.released',
        entity: 'product',
        entityId: productId,
      });
    });
  }

  // =================================================================== CSV export
  async exportProductsCsv(): Promise<string> {
    const rows = await this.db
      .select({
        sku: variants.sku,
        productSlug: products.slug,
        categorySlug: categories.slug,
        productType: products.productType,
        availability: products.availability,
        status: products.status,
        namePl: sql<string>`(select name from product_translations t where t.product_id = ${products.id} and t.locale = 'pl')`,
        nameEn: sql<string>`(select name from product_translations t where t.product_id = ${products.id} and t.locale = 'en')`,
        scaleMm: variants.scaleMm,
        finish: variants.finish,
        pln: sql<
          number | null
        >`(select amount_minor from variant_prices p where p.variant_id = ${variants.id} and p.currency = 'PLN')`.mapWith(
          (v) => (v === null ? null : Number(v)),
        ),
        eur: sql<
          number | null
        >`(select amount_minor from variant_prices p where p.variant_id = ${variants.id} and p.currency = 'EUR')`.mapWith(
          (v) => (v === null ? null : Number(v)),
        ),
        usd: sql<
          number | null
        >`(select amount_minor from variant_prices p where p.variant_id = ${variants.id} and p.currency = 'USD')`.mapWith(
          (v) => (v === null ? null : Number(v)),
        ),
        stock: inventoryLevels.onHand,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .orderBy(asc(products.slug), asc(variants.position))
      .limit(10_000);
    const amount = (v: number | null) => (v === null ? '' : (v / 100).toFixed(2));
    return toCsv(
      PRODUCT_CSV_HEADER,
      rows.map((r) => [
        r.sku,
        r.productSlug,
        r.categorySlug,
        r.productType,
        r.availability,
        r.status,
        r.namePl,
        r.nameEn,
        r.scaleMm,
        r.finish,
        amount(r.pln),
        amount(r.eur),
        amount(r.usd),
        r.stock ?? '',
      ]),
    );
  }

  // =================================================================== CSV import
  /**
   * Bulk upsert from CSV (one row per variant, PRODUCT_CSV_HEADER). Products match on slug,
   * variants on SKU; prices go through setPrices (Omnibus price history) and stock through
   * adjustStock (reason "correction"). dryRun validates and reports without writing.
   */
  async importProductsCsv(csv: string, dryRun: boolean, actor: string) {
    let raw: Record<string, string>[];
    try {
      raw = parseCsv(csv, 5000);
    } catch (e) {
      throw ProblemException.unprocessable(e instanceof Error ? e.message : 'Invalid CSV');
    }
    const errors: { row: number; message: string }[] = [];
    const valid: { row: number; data: ProductCsvRow }[] = [];
    raw.forEach((r, i) => {
      const parsed = productCsvRowSchema.safeParse(r);
      if (parsed.success) valid.push({ row: i + 2, data: parsed.data });
      else
        errors.push({
          row: i + 2,
          message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '),
        });
    });
    const cats = await this.db
      .select({ id: categories.id, slug: categories.slug })
      .from(categories);
    for (const v of valid)
      if (!cats.some((c) => c.slug === v.data.category_slug))
        errors.push({
          row: v.row,
          message: `category_slug "${v.data.category_slug}" does not exist`,
        });
    const existingProducts = await this.db
      .select({ id: products.id, slug: products.slug })
      .from(products);
    const existingVariants = await this.db
      .select({ id: variants.id, sku: variants.sku, productId: variants.productId })
      .from(variants);
    const bySlug = new Map<string, ProductCsvRow[]>();
    for (const v of valid)
      bySlug.set(v.data.product_slug, [...(bySlug.get(v.data.product_slug) ?? []), v.data]);
    const plan = {
      productsCreated: [...bySlug.keys()].filter((s) => !existingProducts.some((p) => p.slug === s))
        .length,
      productsUpdated: [...bySlug.keys()].filter((s) => existingProducts.some((p) => p.slug === s))
        .length,
      variantsCreated: valid.filter((v) => !existingVariants.some((x) => x.sku === v.data.sku))
        .length,
      variantsUpdated: valid.filter((v) => existingVariants.some((x) => x.sku === v.data.sku))
        .length,
    };
    if (dryRun || errors.length > 0) return { dryRun: true, rows: raw.length, errors, plan };

    for (const [slug, group] of bySlug) {
      const first = group[0];
      if (!first) continue;
      const categoryId = cats.find((c) => c.slug === first.category_slug)?.id ?? '';
      let productId = existingProducts.find((p) => p.slug === slug)?.id;
      if (productId) {
        await this.db.transaction(async (tx) => {
          await tx
            .update(products)
            .set({
              categoryId,
              productType: first.product_type,
              availability: first.availability,
              status: first.status,
            })
            .where(eq(products.id, productId ?? ''));
          for (const [locale, name] of [
            ['pl', first.name_pl],
            ['en', first.name_en],
          ] as const)
            await tx
              .update(productTranslations)
              .set({ name })
              .where(
                and(
                  eq(productTranslations.productId, productId ?? ''),
                  eq(productTranslations.locale, locale),
                ),
              );
          await this.audit.record(tx, {
            actor,
            action: 'product.csv_updated',
            entity: 'product',
            entityId: productId ?? null,
            diff: first,
          });
        });
      } else {
        const created = await this.catalog.createProduct(
          {
            key: slug,
            categoryId,
            productType: first.product_type,
            availability: first.availability,
            status: first.status,
            partCount: 1,
            assemblyRequired: false,
            editionSize: first.product_type === 'limited' ? 100 : null,
            craftSpecs: {},
            atmosphere: null,
            position: 0,
            publishAt: null,
            unpublishAt: null,
            isPlaceholder: false,
            translations: {
              pl: { name: first.name_pl, slug, description: '', series: '' },
              en: { name: first.name_en, slug, description: '', series: '' },
            },
          },
          actor,
        );
        productId = created.id;
      }
      for (const row of group) {
        let variantId = existingVariants.find((x) => x.sku === row.sku)?.id;
        const variantInput = {
          sku: row.sku,
          scaleMm: row.scale_mm,
          finish: row.finish,
          taxClass: 'standard',
          position: 0,
        };
        if (variantId) await this.catalog.updateVariant(variantId, variantInput, actor);
        else variantId = (await this.catalog.createVariant(productId, variantInput, actor)).id;
        const prices: Partial<
          Record<Currency, { amountMinor: number; compareAtMinor: null } | null>
        > = {};
        if (row.price_pln !== null)
          prices.PLN = { amountMinor: row.price_pln, compareAtMinor: null };
        if (row.price_eur !== null)
          prices.EUR = { amountMinor: row.price_eur, compareAtMinor: null };
        if (row.price_usd !== null)
          prices.USD = { amountMinor: row.price_usd, compareAtMinor: null };
        if (Object.keys(prices).length) {
          const current = await this.db
            .select({ currency: variantPrices.currency, amount: variantPrices.amountMinor })
            .from(variantPrices)
            .where(eq(variantPrices.variantId, variantId));
          const changed = Object.entries(prices).some(
            ([c, p]) => current.find((x) => x.currency === c)?.amount !== p?.amountMinor,
          );
          if (changed) await this.catalog.setPrices(variantId, prices, actor);
        }
        if (row.stock !== null) {
          const [lvl] = await this.db
            .select({ onHand: inventoryLevels.onHand })
            .from(inventoryLevels)
            .where(eq(inventoryLevels.variantId, variantId))
            .limit(1);
          const delta = row.stock - (lvl?.onHand ?? 0);
          if (delta !== 0)
            await this.catalog.adjustStock(
              variantId,
              { delta, reason: 'correction', note: 'CSV import' },
              actor,
            );
        }
      }
    }
    return { dryRun: false, rows: raw.length, errors, plan };
  }

  /**
   * Trending products: the last `days` days against the `days` before. Signals are anonymous
   * page views, paid units, wishlist adds and stock alerts; score = views + 10 x units +
   * 3 x (wishlist + alerts). Revenue is PLN only (other currencies are listed per order).
   */
  async trends(days: number) {
    const r = await this.db.execute<{
      id: string;
      key: string;
      name: string | null;
      slug: string | null;
      status: string;
      views: number;
      views_prev: number;
      units: number;
      units_prev: number;
      revenue: string | null;
      wishlist: number;
      wishlist_prev: number;
      alerts: number;
      alerts_prev: number;
    }>(sql`
      with w as (
        select (now() at time zone 'Europe/Warsaw')::date - ${days - 1}::int as cur_from,
               (now() at time zone 'Europe/Warsaw')::date - ${2 * days - 1}::int as prev_from
      ),
      v as (
        select product_id,
          sum(views) filter (where day >= w.cur_from)::int as cur,
          sum(views) filter (where day < w.cur_from)::int as prev
        from product_views_daily, w where day >= w.prev_from group by product_id
      ),
      s as (
        select l.product_id,
          sum(l.quantity) filter (where o.paid_at >= w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as cur,
          sum(l.quantity) filter (where o.paid_at < w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as prev,
          sum(l.total_minor) filter (where o.paid_at >= w.cur_from::timestamp at time zone 'Europe/Warsaw' and o.currency = 'PLN')::text as revenue
        from order_lines l join orders o on o.id = l.order_id, w
        where o.paid_at >= w.prev_from::timestamp at time zone 'Europe/Warsaw'
        group by l.product_id
      ),
      wl as (
        select product_id,
          count(*) filter (where created_at >= w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as cur,
          count(*) filter (where created_at < w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as prev
        from wishlist_items, w where created_at >= w.prev_from::timestamp at time zone 'Europe/Warsaw' group by product_id
      ),
      al as (
        select product_id,
          count(*) filter (where created_at >= w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as cur,
          count(*) filter (where created_at < w.cur_from::timestamp at time zone 'Europe/Warsaw')::int as prev
        from stock_alerts, w where created_at >= w.prev_from::timestamp at time zone 'Europe/Warsaw' group by product_id
      )
      select p.id, p.slug as key, t.name, t.slug, p.status,
        coalesce(v.cur, 0) as views, coalesce(v.prev, 0) as views_prev,
        coalesce(s.cur, 0) as units, coalesce(s.prev, 0) as units_prev, s.revenue,
        coalesce(wl.cur, 0) as wishlist, coalesce(wl.prev, 0) as wishlist_prev,
        coalesce(al.cur, 0) as alerts, coalesce(al.prev, 0) as alerts_prev
      from products p
      left join product_translations t on t.product_id = p.id and t.locale = 'pl'
      left join v on v.product_id = p.id
      left join s on s.product_id = p.id
      left join wl on wl.product_id = p.id
      left join al on al.product_id = p.id
      where p.status <> 'archived'
        and (v.product_id is not null or s.product_id is not null
          or wl.product_id is not null or al.product_id is not null)`);
    const score = (views: number, units: number, interest: number) =>
      views + 10 * units + 3 * interest;
    const items = r.rows
      .map((x) => {
        const cur = score(x.views, x.units, x.wishlist + x.alerts);
        const prev = score(x.views_prev, x.units_prev, x.wishlist_prev + x.alerts_prev);
        return {
          productId: x.id,
          key: x.key,
          name: x.name ?? x.key,
          slug: x.slug,
          status: x.status,
          views: x.views,
          viewsPrev: x.views_prev,
          units: x.units,
          unitsPrev: x.units_prev,
          revenueMinor: Number(x.revenue ?? 0),
          wishlist: x.wishlist,
          alerts: x.alerts,
          score: cur,
          scorePrev: prev,
          /** Percentage change of the score; null when there was nothing before ("new"). */
          changePct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null,
        };
      })
      .filter((x) => x.score > 0 || x.scorePrev > 0)
      .sort((a, b) => b.score - a.score || b.units - a.units);
    return { days, items: items.slice(0, 100) };
  }

  /** Active resins at or below their alarm level, with the reorder link for the dashboard. */
  lowResins() {
    return this.db
      .select({
        id: resins.id,
        brand: resins.brand,
        name: resins.name,
        stockMl: resins.stockMl,
        lowStockMl: resins.lowStockMl,
        supplier: resins.supplier,
        buyUrl: resins.buyUrl,
      })
      .from(resins)
      .where(and(eq(resins.active, true), sql`${resins.stockMl} <= ${resins.lowStockMl}`))
      .orderBy(asc(resins.stockMl));
  }

  /** Dashboard counters: work waiting for people and the last 7 days of sales. */
  async attention() {
    const r = await this.db.execute<{
      open_tasks: number;
      alerts_waiting: number;
      ready_to_ship: number;
      to_produce: number;
      open_tickets: number;
      orders_today: number;
      paid_7d: number;
      revenue_7d: string | null;
      pending_returns: number;
      open_claims: number;
    }>(sql`select
      (select count(*)::int from admin_tasks where status = 'open') as open_tasks,
      (select count(*)::int from stock_alerts where notified_at is null) as alerts_waiting,
      (select count(*)::int from order_lines where status = 'ready_to_ship') as ready_to_ship,
      (select count(*)::int from order_lines where status in ('paid','awaiting_cod','backordered')) as to_produce,
      (select count(*)::int from tickets where status = 'open') as open_tickets,
      (select count(*)::int from orders where created_at >= date_trunc('day', now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw') as orders_today,
      (select count(*)::int from orders where paid_at > now() - interval '7 days') as paid_7d,
      (select sum(total_minor)::text from orders where paid_at > now() - interval '7 days' and currency = 'PLN') as revenue_7d,
      (select count(*)::int from withdrawals where status = 'received') as pending_returns,
      (select count(*)::int from claims where status = 'submitted') as open_claims`);
    const row = r.rows[0];
    return {
      openTasks: row?.open_tasks ?? 0,
      stockAlertsWaiting: row?.alerts_waiting ?? 0,
      readyToShip: row?.ready_to_ship ?? 0,
      toProduce: row?.to_produce ?? 0,
      openTickets: row?.open_tickets ?? 0,
      ordersToday: row?.orders_today ?? 0,
      paid7d: row?.paid_7d ?? 0,
      revenue7dMinor: Number(row?.revenue_7d ?? 0),
      pendingReturns: row?.pending_returns ?? 0,
      openClaims: row?.open_claims ?? 0,
    };
  }
}
