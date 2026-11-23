import { type DbHandle, adminTasks, orders, payments, processedWebhookEvents } from '@3dmini/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { DB } from '../../database/database.module.js';
import { ShopService } from '../shop/shop.service.js';

export type PaymentProvider = 'stripe' | 'simulator';

/**
 * PaymentPort (ADR-0008, ADR-0026). With STRIPE_SECRET_KEY set, payments go through a hosted
 * Stripe Checkout Session (card, BLIK, Przelewy24, Apple Pay, Google Pay, Link, PayPal - the
 * methods enabled in the Stripe Dashboard; wallets show as express buttons on the hosted page).
 * Without a key the signed local simulator runs the same settlement code path.
 * Card data never touches our servers (SAQ-A).
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(DB) private readonly db: DbHandle,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(ShopService) private readonly shop: ShopService,
  ) {
    this.stripe = env.STRIPE_SECRET_KEY
      ? new Stripe(env.STRIPE_SECRET_KEY, {
          apiVersion: '2026-11-18.endive',
          maxNetworkRetries: 2,
          timeout: 8000,
          appInfo: { name: '3dmini-store' },
        })
      : null;
  }

  get provider(): PaymentProvider {
    return this.stripe ? 'stripe' : 'simulator';
  }

  get client(): Stripe | null {
    return this.stripe;
  }

  private orderPath(locale: string, number: string): string {
    return locale === 'en' ? `/en/order/${number}` : `/zamowienie/${number}`;
  }

  /**
   * URL the customer is sent to for a pending payment row. Stripe: creates a Checkout Session
   * (idempotency key = payment id; session expiry from settings, reservations live longer -
   * ADR-0010). Simulator: signed local page.
   */
  async start(paymentId: string, lookupToken: string | null): Promise<string> {
    if (!this.stripe) return this.shop.simulatorUrl(paymentId);
    const [row] = await this.db.db
      .select({
        id: payments.id,
        amountMinor: payments.amountMinor,
        currency: payments.currency,
        status: payments.status,
        number: orders.number,
        orderId: orders.id,
        email: orders.email,
        locale: orders.locale,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(eq(payments.id, paymentId))
      .limit(1);
    if (row?.status !== 'pending')
      throw ProblemException.conflict('Payment is not pending').withCode('payment_not_pending');
    const base = this.env.APP_URL.replace(/\/$/, '');
    const back = `${base}${this.orderPath(row.locale, row.number)}${lookupToken ? `?t=${lookupToken}` : ''}`;
    const minutes = Math.max(30, this.shop.settingNumber('checkout.stripe_session_expiry_minutes'));
    const meta = { orderId: row.orderId, paymentId: row.id, number: row.number };
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        client_reference_id: row.number,
        customer_email: row.email,
        locale: row.locale === 'en' ? 'en' : 'pl',
        // One line with the server-computed total: Stripe never recalculates our prices.
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: row.currency.toLowerCase(),
              unit_amount: row.amountMinor,
              product_data: {
                name: `${row.locale === 'en' ? 'Order' : 'Zamówienie'} ${row.number}`,
              },
            },
          },
        ],
        metadata: meta,
        payment_intent_data: { metadata: meta },
        expires_at: Math.floor(Date.now() / 1000) + minutes * 60,
        success_url: `${back}${back.includes('?') ? '&' : '?'}paid=1`,
        cancel_url: back,
      },
      { idempotencyKey: `checkout-session:${row.id}` },
    );
    await this.db.db
      .update(payments)
      .set({ provider: 'stripe', providerRef: session.id })
      .where(eq(payments.id, row.id));
    if (!session.url) throw new Error('Stripe did not return a Checkout URL');
    return session.url;
  }

  /** Verifies the Stripe-Signature header against the raw body (throws on mismatch). */
  verifyWebhook(raw: Buffer, signature: string | undefined): Stripe.Event {
    if (!this.stripe || !this.env.STRIPE_WEBHOOK_SECRET)
      throw ProblemException.notFound('Stripe is not configured');
    if (!signature) throw ProblemException.forbidden('Missing signature');
    try {
      return this.stripe.webhooks.constructEvent(raw, signature, this.env.STRIPE_WEBHOOK_SECRET);
    } catch {
      throw ProblemException.forbidden('Invalid signature');
    }
  }

  /**
   * Applies a verified event exactly once: event.id goes into processed_webhook_events in the
   * same transaction as the state change (MASTER_PROMPT <inventory_orders_integrity>).
   */
  async apply(event: Stripe.Event): Promise<'processed' | 'duplicate' | 'ignored'> {
    return this.db.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(processedWebhookEvents)
        .values({ provider: 'stripe', eventId: event.id })
        .onConflictDoNothing()
        .returning();
      if (inserted.length === 0) return 'duplicate';
      if (
        event.type === 'checkout.session.completed' ||
        event.type === 'checkout.session.async_payment_succeeded'
      ) {
        {
          const session = event.data.object;
          const paymentId = session.metadata?.paymentId;
          if (!paymentId) return 'ignored';
          if (session.payment_status !== 'paid') return 'processed'; // async method still pending
          const intent =
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : (session.payment_intent?.id ?? session.id);
          await this.shop.settlePayment(tx, paymentId, intent);
          return 'processed';
        }
      }
      if (
        event.type === 'checkout.session.async_payment_failed' ||
        event.type === 'checkout.session.expired'
      ) {
        {
          const paymentId = event.data.object.metadata?.paymentId;
          if (paymentId)
            await this.shop.failPayment(
              paymentId,
              event.type === 'checkout.session.expired' ? 'session_expired' : 'async_failed',
              tx,
            );
          return 'processed';
        }
      }
      if (event.type === 'charge.dispute.created') {
        {
          const dispute = event.data.object;
          const intent =
            typeof dispute.payment_intent === 'string'
              ? dispute.payment_intent
              : (dispute.payment_intent?.id ?? '');
          const [p] = intent
            ? await tx
                .select({ orderId: payments.orderId })
                .from(payments)
                .where(and(eq(payments.provider, 'stripe'), eq(payments.providerRef, intent)))
                .limit(1)
            : [];
          await tx
            .insert(adminTasks)
            .values({
              kind: 'dispute',
              dedupeKey: `dispute:${dispute.id}`,
              title: `Spór płatności (chargeback) ${dispute.id}`,
              details: {
                orderId: p?.orderId ?? null,
                amountMinor: dispute.amount,
                currency: dispute.currency.toUpperCase(),
                reason: dispute.reason,
                evidenceDueBy: dispute.evidence_details.due_by ?? null,
              },
            })
            .onConflictDoNothing();
          return 'processed';
        }
      }
      this.log.debug(`ignored Stripe event ${event.type}`);
      return 'ignored';
    });
  }
}
