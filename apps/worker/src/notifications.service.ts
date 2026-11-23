import { type Currency, type EventEnvelope, settingsRegistry } from '@3dmini/contracts';
import {
  type DbHandle,
  claims,
  outboxEvents,
  invoices,
  notificationsLog,
  orderLines,
  orders,
  platformSettings,
  refunds,
  shipments,
  ticketMessages,
  tickets,
  withdrawals,
} from '@3dmini/db';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createTransport, type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import { ConsumersService } from './consumers.service.js';
import { type Email, type Locale, type OrderEmailData, emails } from './emails.js';
import { LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';
import { invoicingFor } from './invoicing.js';

type Tx = Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0];

/**
 * Notification consumers (S7): every customer-facing email is sent from here, triggered by
 * outbox events. EmailPort: SMTP (Mailpit locally, Brevo SMTP relay in production). A unique
 * dedupe key in notifications_log keeps retries from sending twice.
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly transport: Transporter;

  constructor(
    @Inject(ConsumersService) private readonly consumers: ConsumersService,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {
    this.transport = createTransport(env.SMTP_URL);
  }

  /**
   * Reads through the consumer's own transaction: a second pool connection per handler can
   * deadlock the pool when every connection is already held by an open consumer transaction.
   */
  private async brand(tx: Tx): Promise<string> {
    const [row] = await tx
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, 'brand.name'))
      .limit(1);
    return typeof row?.value === 'string' ? row.value : settingsRegistry['brand.name'].default;
  }

  private async send(
    tx: Tx,
    dedupeKey: string,
    to: string,
    template: string,
    email: Email,
    orderId?: string,
  ): Promise<void> {
    const inserted = await tx
      .insert(notificationsLog)
      .values({ dedupeKey, recipient: to, template, orderId: orderId ?? null, status: 'sent' })
      .onConflictDoNothing()
      .returning();
    if (inserted.length === 0) return;
    await this.transport.sendMail({
      from: this.env.MAIL_FROM,
      to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    this.log.info({ template, orderId }, 'email sent');
  }

  private async orderData(
    tx: Tx,
    orderId: string,
  ): Promise<(OrderEmailData & { email: string; id: string }) | null> {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!o) return null;
    const lines = await tx
      .select({ name: orderLines.name, quantity: orderLines.quantity, scaleMm: orderLines.scaleMm })
      .from(orderLines)
      .where(eq(orderLines.orderId, orderId));
    const locale = o.locale === 'en' ? 'en' : 'pl';
    const path = locale === 'pl' ? '/zamowienie' : '/en/order';
    return {
      id: o.id,
      email: o.email,
      brand: await this.brand(tx),
      locale,
      number: o.number,
      // Signed-in customers open it from the account; guests use number + email lookup.
      orderUrl: `${this.env.APP_URL}${path}/${o.number}`,
      totalMinor: o.totalMinor,
      currency: o.currency as Currency,
      etaFrom: o.etaFrom,
      etaTo: o.etaTo,
      lines,
      paymentMethod: o.paymentMethod,
    };
  }

  /** Issues the invoice record (FakeInvoicingAdapter numbering FV/YYYY/MM/NNNN, ADR-0016). */
  private async issueInvoice(tx: Tx, orderId: string): Promise<void> {
    const [exists] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.orderId, orderId))
      .limit(1);
    if (exists) return;
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!o) return;
    const invoicing = invoicingFor(this.env);
    if (invoicing.provider !== 'fake') {
      const address = o.shippingAddress as {
        name: string;
        line1: string;
        postalCode: string;
        city: string;
        countryCode: string;
      };
      const billing = o.billing as { company?: string; nip?: string } | null;
      const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
      const positions = lines
        .filter((l) => l.status !== 'cancelled')
        .map((l) => ({
          name: `${l.name} ${l.scaleMm} mm (${l.sku})`,
          quantity: l.quantity,
          totalGrossMinor: l.totalMinor,
          vatRateBp: l.vatRateBp,
        }));
      const extra = o.shippingMinor + o.codFeeMinor;
      if (extra > 0)
        positions.push({
          name: o.locale === 'en' ? 'Shipping' : 'Dostawa',
          quantity: 1,
          totalGrossMinor: extra,
          vatRateBp: lines[0]?.vatRateBp ?? 2300,
        });
      // A provider failure throws: the consumer transaction rolls back and pg-boss retries.
      const issued = await invoicing.issue({
        orderNumber: o.number,
        issueDate: new Date().toISOString().slice(0, 10),
        currency: o.currency,
        locale: o.locale === 'en' ? 'en' : 'pl',
        exempt: o.taxRegime === 'exempt',
        buyer: {
          name: address.name,
          email: o.email,
          street: address.line1,
          postCode: address.postalCode,
          city: address.city,
          country: address.countryCode,
          company: billing?.company,
          nip: billing?.nip,
        },
        positions,
      });
      if (issued) {
        await tx.insert(invoices).values({
          orderId,
          number: issued.number,
          provider: invoicing.provider,
          totalMinor: o.totalMinor,
          vatMinor: o.vatMinor,
          currency: o.currency,
          documentKey: `fakturownia:${issued.externalId}`,
        });
        return;
      }
    }
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('invoice_numbering'))`);
    const now = new Date();
    const prefix = `FV/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/`;
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(invoices)
      .where(sql`${invoices.number} like ${`${prefix}%`}`);
    await tx.insert(invoices).values({
      orderId,
      number: `${prefix}${String((count?.n ?? 0) + 1).padStart(4, '0')}`,
      provider: 'fake',
      totalMinor: o.totalMinor,
      vatMinor: o.vatMinor,
      currency: o.currency,
    });
  }

  onModuleInit(): void {
    const on = (
      type: Parameters<ConsumersService['subscribe']>[0],
      name: string,
      handler: (event: EventEnvelope, tx: Tx) => Promise<void>,
    ) => {
      this.consumers.subscribe(type, name, handler);
    };
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed view of a validated payload
    const payload = <T>(e: EventEnvelope): T => e.payload as T;

    on('orders.order_placed', 'email.order-placed', async (e, tx) => {
      const d = await this.orderData(tx, payload<{ orderId: string }>(e).orderId);
      if (!d) return;
      await this.send(
        tx,
        `order-placed:${d.id}`,
        d.email,
        'order-placed',
        emails.orderPlaced(d),
        d.id,
      );
      if (d.paymentMethod === 'cod') await this.issueInvoice(tx, d.id);
    });
    on('payments.payment_succeeded', 'email.payment-received', async (e, tx) => {
      const { orderId, paymentId } = payload<{ orderId: string; paymentId: string }>(e);
      await this.issueInvoice(tx, orderId);
      const d = await this.orderData(tx, orderId);
      if (d)
        await this.send(
          tx,
          `payment:${paymentId}`,
          d.email,
          'payment-received',
          emails.paymentReceived(d),
          d.id,
        );
    });
    on('payments.payment_failed', 'email.payment-failed', async (e, tx) => {
      const { orderId, paymentId } = payload<{ orderId: string; paymentId: string }>(e);
      const d = await this.orderData(tx, orderId);
      if (d)
        await this.send(
          tx,
          `payment-failed:${paymentId}`,
          d.email,
          'payment-failed',
          emails.paymentFailed(d),
          d.id,
        );
    });
    on('orders.order_cancelled', 'email.order-cancelled', async (e, tx) => {
      const d = await this.orderData(tx, payload<{ orderId: string }>(e).orderId);
      if (d)
        await this.send(
          tx,
          `cancelled:${d.id}`,
          d.email,
          'order-cancelled',
          emails.cancelled(d),
          d.id,
        );
    });
    on('shipping.shipment_shipped', 'email.shipped', async (e, tx) => {
      const { orderId, shipmentId } = payload<{ orderId: string; shipmentId: string }>(e);
      const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
      const d = await this.orderData(tx, orderId);
      if (d && s)
        await this.send(
          tx,
          `shipped:${shipmentId}`,
          d.email,
          'shipped',
          emails.shipped(d, s.trackingNumber, s.carrier),
          d.id,
        );
    });
    on('shipping.shipment_delivered', 'email.delivered', async (e, tx) => {
      const { orderId, shipmentId } = payload<{ orderId: string; shipmentId: string }>(e);
      const d = await this.orderData(tx, orderId);
      if (d)
        await this.send(
          tx,
          `delivered:${shipmentId}`,
          d.email,
          'delivered',
          emails.delivered(d),
          d.id,
        );
    });
    on('returns.withdrawal_submitted', 'email.withdrawal-ack', async (e, tx) => {
      const { orderId, withdrawalId } = payload<{ orderId: string; withdrawalId: string }>(e);
      const [w] = await tx
        .select()
        .from(withdrawals)
        .where(eq(withdrawals.id, withdrawalId))
        .limit(1);
      const d = await this.orderData(tx, orderId);
      if (!w || !d) return;
      const lines = await tx
        .select({ name: orderLines.name, sku: orderLines.sku, quantity: orderLines.quantity })
        .from(orderLines)
        .where(inArray(orderLines.id, w.lineIds));
      // Durable-medium acknowledgment goes to both the order email and the statement email.
      const recipients = [...new Set([d.email, w.email])];
      for (const to of recipients) {
        await this.send(
          tx,
          `withdrawal:${withdrawalId}:${to}`,
          to,
          'withdrawal-ack',
          emails.withdrawalAck(d, w.statementAt, {
            name: w.name,
            items: lines.map((l) => `${l.quantity} × ${l.name} (${l.sku})`),
          }),
          d.id,
        );
      }
      await tx
        .update(withdrawals)
        .set({ acknowledgedAt: new Date() })
        .where(eq(withdrawals.id, withdrawalId));
    });
    on('payments.refund_issued', 'email.refund', async (e, tx) => {
      const { orderId, refundId } = payload<{ orderId: string; refundId: string }>(e);
      const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).limit(1);
      const d = await this.orderData(tx, orderId);
      if (d && r)
        await this.send(
          tx,
          `refund:${refundId}`,
          d.email,
          'refund',
          emails.refund(d, r.amountMinor),
          d.id,
        );
    });
    on('returns.claim_submitted', 'email.claim-received', async (e, tx) => {
      const { orderId, claimId } = payload<{ orderId: string; claimId: string }>(e);
      const [c] = await tx
        .select({ id: claims.id })
        .from(claims)
        .where(eq(claims.id, claimId))
        .limit(1);
      const d = await this.orderData(tx, orderId);
      if (d && c)
        await this.send(
          tx,
          `claim:${claimId}`,
          d.email,
          'claim-received',
          emails.claimReceived(d),
          d.id,
        );
    });
    on('support.ticket_created', 'email.ticket-received', async (e, tx) => {
      const { ticketId } = payload<{ ticketId: string }>(e);
      const [t] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
      if (t)
        await this.send(
          tx,
          `ticket:${ticketId}`,
          t.email,
          'ticket-received',
          emails.ticketReceived(await this.brand(tx), 'pl', t.number, t.subject),
        );
    });
    on('support.ticket_replied', 'email.ticket-reply', async (e, tx) => {
      const { ticketId } = payload<{ ticketId: string }>(e);
      const [t] = await tx.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
      const [m] = await tx
        .select()
        .from(ticketMessages)
        .where(and(eq(ticketMessages.ticketId, ticketId), eq(ticketMessages.author, 'staff')))
        .orderBy(desc(ticketMessages.createdAt))
        .limit(1);
      if (t && m)
        await this.send(
          tx,
          `ticket-reply:${m.id}`,
          t.email,
          'ticket-reply',
          emails.ticketReply(await this.brand(tx), 'pl', t.number, t.subject, m.body),
        );
    });
    on('identity.magic_link_requested', 'email.magic-link', async (e, tx) => {
      const { email, token, locale } = payload<{ email: string; token: string; locale: Locale }>(e);
      const path = locale === 'pl' ? '/konto/zaloguj' : '/en/account/sign-in';
      await this.send(
        tx,
        `magic:${token.slice(0, 16)}`,
        email,
        'magic-link',
        emails.magicLink(await this.brand(tx), locale, `${this.env.APP_URL}${path}?token=${token}`),
      );
      // The raw sign-in token must not stay in the outbox after it was delivered.
      await tx
        .update(outboxEvents)
        .set({ payload: sql`jsonb_set(${outboxEvents.payload}, '{token}', '"[redacted]"')` })
        .where(eq(outboxEvents.id, e.id));
    });
  }
}
