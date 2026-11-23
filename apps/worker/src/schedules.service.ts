import { writeFile } from 'node:fs/promises';
import {
  type DbHandle,
  inventoryLevels,
  orderLineEvents,
  orderLines,
  orders,
  outboxEvents,
  payments,
  platformSettings,
  publishEvent,
  stockReservations,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lt, lte, sql } from 'drizzle-orm';
import { createTransport } from 'nodemailer';
import type { Logger } from 'pino';
import { BossService } from './boss.service.js';
import { DB, LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';

/**
 * Cron schedules (pg-boss) and the liveness file used by the Docker healthcheck:
 * - reservation sweeper every minute (ADR-0010 safety net: expired reservations are released,
 *   unpaid orders cancelled, stock never leaks);
 * - outbox cleanup daily; accountant pack on the 1st of every month (MASTER_PROMPT <finance>).
 */
@Injectable()
export class SchedulesService {
  constructor(
    @Inject(BossService) private readonly bossService: BossService,
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  async start(): Promise<void> {
    const boss = this.bossService.boss;
    const jobs: [string, string, () => Promise<unknown>][] = [
      ['system.heartbeat', '* * * * *', () => this.touch()],
      ['inventory.sweep-reservations', '* * * * *', () => this.sweepReservations()],
      ['system.cleanup', '17 3 * * *', () => this.cleanup()],
      ['finance.accountant-pack', '0 6 1 * *', () => this.accountantPack()],
    ];
    for (const [name, cron, fn] of jobs) {
      await boss.createQueue(name);
      await boss.schedule(name, cron, null, { tz: 'Europe/Warsaw' });
      await boss.work(name, async () => {
        await fn();
      });
    }
    await this.touch();
  }

  async touch(): Promise<void> {
    await writeFile(this.env.HEARTBEAT_FILE, new Date().toISOString()).catch(() => undefined);
  }

  /** Releases expired reservations and cancels orders that were never paid. Returns orders swept. */
  async sweepReservations(): Promise<number> {
    const expired = await this.handle.db
      .selectDistinct({ orderId: stockReservations.orderId })
      .from(stockReservations)
      .where(
        and(eq(stockReservations.status, 'active'), lte(stockReservations.expiresAt, sql`now()`)),
      )
      .limit(200);
    for (const { orderId } of expired) {
      await this.handle.db.transaction(async (tx) => {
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
        const pending = await tx
          .select()
          .from(orderLines)
          .where(and(eq(orderLines.orderId, orderId), eq(orderLines.status, 'pending_payment')));
        if (pending.length === 0) return;
        for (const l of pending) {
          await tx.update(orderLines).set({ status: 'cancelled' }).where(eq(orderLines.id, l.id));
          await tx.insert(orderLineEvents).values({
            lineId: l.id,
            fromStatus: 'pending_payment',
            toStatus: 'cancelled',
            actor: 'system',
            note: 'reservation expired',
          });
        }
        await tx
          .update(payments)
          .set({ status: 'cancelled' })
          .where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending')));
        await tx
          .update(orders)
          .set({ status: 'cancelled', cancelledAt: new Date() })
          .where(and(eq(orders.id, orderId), eq(orders.status, 'pending_payment')));
        await publishEvent(tx, 'orders.order_cancelled', orderId, { orderId, by: 'system' });
      });
    }
    if (expired.length > 0)
      this.log.info({ orders: expired.length }, 'expired reservations released');
    return expired.length;
  }

  async cleanup(): Promise<void> {
    await this.handle.db
      .delete(outboxEvents)
      .where(
        and(
          eq(outboxEvents.status, 'published'),
          lt(outboxEvents.publishedAt, sql`now() - interval '30 days'`),
        ),
      );
    await this.handle.db.execute(sql`DELETE FROM idempotency_keys WHERE expires_at < now()`);
    await this.handle.db.execute(
      sql`DELETE FROM magic_links WHERE expires_at < now() - interval '1 day'`,
    );
  }

  /** Emails last month's orders CSV + summary to the accountant (setting finance.accountant_email). */
  async accountantPack(now = new Date()): Promise<void> {
    const [setting] = await this.handle.db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, 'finance.accountant_email'))
      .limit(1);
    const to = typeof setting?.value === 'string' ? setting.value : '';
    if (!to) return;
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const month = from.toISOString().slice(0, 7);
    const rows = await this.handle.db
      .select({
        number: orders.number,
        paidAt: orders.paidAt,
        country: orders.countryCode,
        currency: orders.currency,
        totalMinor: orders.totalMinor,
        vatMinor: orders.vatMinor,
        payment: orders.paymentMethod,
        status: orders.status,
      })
      .from(orders)
      .where(and(gte(orders.paidAt, from), lt(orders.paidAt, until)));
    const byCurrency = new Map<string, { gross: number; vat: number; n: number }>();
    for (const r of rows) {
      const c = byCurrency.get(r.currency) ?? { gross: 0, vat: 0, n: 0 };
      c.gross += r.totalMinor;
      c.vat += r.vatMinor;
      c.n += 1;
      byCurrency.set(r.currency, c);
    }
    const summary = [...byCurrency.entries()].map(
      ([cur, v]) =>
        `${cur}: ${v.n} zamówień, brutto ${(v.gross / 100).toFixed(2)}, VAT ${(v.vat / 100).toFixed(2)}, netto ${((v.gross - v.vat) / 100).toFixed(2)}`,
    );
    const csv = [
      'number,paid_at,country,currency,total_minor,vat_minor,payment,status',
      ...rows.map((r) =>
        [
          r.number,
          r.paidAt?.toISOString() ?? '',
          r.country,
          r.currency,
          r.totalMinor,
          r.vatMinor,
          r.payment,
          r.status,
        ].join(','),
      ),
    ].join('\n');
    await createTransport(this.env.SMTP_URL).sendMail({
      from: this.env.MAIL_FROM,
      to,
      subject: `Paczka dla księgowej ${month}`,
      text: [
        `Zestawienie sprzedaży za ${month}.`,
        ...summary,
        '',
        'Szczegóły i pliki CSV (VAT, zwroty, opakowania EPR): panel → Finanse.',
      ].join('\n'),
      attachments: [
        {
          filename: `${month}-orders.csv`,
          content: String.fromCharCode(0xfeff) + csv,
          contentType: 'text/csv; charset=utf-8',
        },
      ],
    });
    this.log.info({ month, orders: rows.length }, 'accountant pack sent');
  }
}
