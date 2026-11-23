import { settingsRegistry, type EventEnvelope } from '@3dmini/contracts';
import {
  type DbHandle,
  adminTasks,
  costEntries,
  creditNotes,
  customers,
  eprRegistrations,
  invoices,
  notificationsLog,
  payments,
  platformSettings,
  productTranslations,
  refunds,
  sessions,
  staffUsers,
} from '@3dmini/db';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { createTransport, type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import Stripe from 'stripe';
import { BossService } from './boss.service.js';
import { ConsumersService } from './consumers.service.js';
import { type Email, type Locale, emails } from './emails.js';
import { DB, LOGGER, WORKER_ENV, type WorkerEnv } from './env.js';

type Tx = Parameters<Parameters<DbHandle['db']['transaction']>[0]>[0];
type Exec = DbHandle['db'] | Tx;

/**
 * Launch-completion consumers and schedules (ADR-0026):
 * - stock alerts / drop waitlist e-mails (every 5 minutes, batch-capped for the e-mail quota);
 * - login alerts for new devices; credit notes and Stripe refunds after refund_issued;
 * - daily EPR registration check, weekly cost report, IndexNow pings on publish.
 */
@Injectable()
export class LaunchService implements OnModuleInit {
  private readonly transport: Transporter;
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(ConsumersService) private readonly consumers: ConsumersService,
    @Inject(BossService) private readonly bossService: BossService,
    @Inject(WORKER_ENV) private readonly env: WorkerEnv,
    @Inject(LOGGER) private readonly log: Logger,
  ) {
    this.transport = createTransport(env.SMTP_URL);
    this.stripe = env.STRIPE_SECRET_KEY
      ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2026-11-18.endive', maxNetworkRetries: 2 })
      : null;
  }

  private async brand(tx: Exec): Promise<string> {
    const [row] = await tx
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, 'brand.name'))
      .limit(1);
    return typeof row?.value === 'string' ? row.value : settingsRegistry['brand.name'].default;
  }

  /** Dedupe via notifications_log (unique key): retries never send twice. */
  private async send(tx: Exec, dedupeKey: string, to: string, template: string, email: Email) {
    const inserted = await tx
      .insert(notificationsLog)
      .values({ dedupeKey, recipient: to, template, status: 'sent' })
      .onConflictDoNothing()
      .returning();
    if (inserted.length === 0) return false;
    await this.transport.sendMail({
      from: this.env.MAIL_FROM,
      to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    return true;
  }

  private productUrl(locale: Locale, slug: string): string {
    return `${this.env.APP_URL}${locale === 'en' ? '/en/product' : '/produkt'}/${encodeURIComponent(slug)}`;
  }

  onModuleInit(): void {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed view of a validated payload
    const payload = <T>(e: EventEnvelope): T => e.payload as T;

    this.consumers.subscribe('identity.signed_in', 'email.login-alert', async (e, tx) => {
      const { customerId, method, device } = payload<{
        customerId: string;
        method: string;
        device: string;
      }>(e);
      const [c] = await tx.select().from(customers).where(eq(customers.id, customerId)).limit(1);
      if (!c) return;
      // Only for a device we have not seen before (first session with this user agent).
      const [seen] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(sessions)
        .where(
          and(
            eq(sessions.subjectType, 'customer'),
            eq(sessions.subjectId, customerId),
            eq(sessions.userAgent, device),
          ),
        );
      if ((seen?.n ?? 0) > 1) return;
      await this.send(
        tx,
        `login:${e.id}`,
        c.email,
        'login-alert',
        emails.loginAlert(await this.brand(tx), 'pl', device, method, `${this.env.APP_URL}/konto`),
      );
    });

    this.consumers.subscribe('payments.refund_issued', 'finance.credit-note', async (e, tx) => {
      const { orderId, refundId } = payload<{ orderId: string; refundId: string }>(e);
      await this.creditNote(tx, orderId, refundId);
    });

    this.consumers.subscribe('payments.refund_issued', 'payments.stripe-refund', async (e, tx) => {
      const { refundId } = payload<{ refundId: string }>(e);
      await this.stripeRefund(tx, refundId);
    });

    this.consumers.subscribe('catalog.back_in_stock', 'email.waitlist-release', async (e) => {
      await this.stockAlerts(payload<{ productId: string }>(e).productId, true);
    });

    this.consumers.subscribe('catalog.product_published', 'seo.indexnow', async (e, tx) => {
      await this.indexNow(tx, payload<{ productId: string }>(e).productId);
    });
  }

  async start(): Promise<void> {
    const boss = this.bossService.boss;
    const jobs: [string, string, () => Promise<unknown>][] = [
      ['catalog.stock-alerts', '*/5 * * * *', () => this.stockAlerts()],
      ['compliance.epr-check', '30 6 * * *', () => this.eprCheck()],
      ['finance.cost-report', '0 7 * * 1', () => this.costReport()],
    ];
    for (const [name, cron, fn] of jobs) {
      await boss.createQueue(name);
      await boss.schedule(name, cron, null, { tz: 'Europe/Warsaw' });
      await boss.work(name, async () => {
        await fn();
      });
    }
  }

  // ------------------------------------------------------------------ stock alerts
  /**
   * Sends back-in-stock / drop e-mails for products that are sellable now. `force` = the owner
   * released a drop waitlist manually (product must still be active and published).
   */
  async stockAlerts(productId?: string, force = false): Promise<number> {
    const due = await this.handle.db.execute<{
      id: string;
      email: string;
      locale: string;
      kind: 'back_in_stock' | 'drop';
      name: string;
      slug: string;
    }>(sql`
      select a.id, a.email, a.locale, a.kind, pt.name, pt.slug
      from stock_alerts a
      join products p on p.id = a.product_id
      join product_translations pt on pt.product_id = p.id and pt.locale = a.locale
      where a.notified_at is null
        and p.status = 'active'
        and (p.publish_at is null or p.publish_at <= now())
        and (p.unpublish_at is null or p.unpublish_at > now())
        ${productId ? sql`and a.product_id = ${productId}` : sql``}
        and (${force} or p.availability <> 'in_stock' or exists (
          select 1 from variants v join inventory_levels il on il.variant_id = v.id
          where v.product_id = p.id and (a.variant_id is null or v.id = a.variant_id)
            and il.on_hand - il.reserved > 0))
      order by a.created_at
      limit ${this.env.STOCK_ALERT_BATCH}`);
    let sent = 0;
    for (const a of due.rows) {
      await this.handle.db.transaction(async (tx) => {
        const claimed = await tx.execute(
          sql`update stock_alerts set notified_at = now() where id = ${a.id} and notified_at is null returning id`,
        );
        if (claimed.rows.length === 0) return;
        const locale: Locale = a.locale === 'en' ? 'en' : 'pl';
        if (
          await this.send(
            tx,
            `stock-alert:${a.id}`,
            a.email,
            'stock-alert',
            emails.backInStock(
              await this.brand(tx),
              locale,
              a.name,
              this.productUrl(locale, a.slug),
              a.kind,
            ),
          )
        )
          sent += 1;
      });
    }
    if (sent > 0) this.log.info({ sent }, 'stock alerts sent');
    return sent;
  }

  // -------------------------------------------------------------- refunds / credit
  /** Credit note for every refund of an invoiced order (KOR/YYYY/MM/NNNN, fake numbering). */
  async creditNote(tx: Tx, orderId: string, refundId: string): Promise<void> {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.orderId, orderId)).limit(1);
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).limit(1);
    if (!inv || !r) return;
    if (inv.provider !== 'fake') {
      // Corrections in the invoicing SaaS are issued by the owner there (KSeF correction flow).
      await tx
        .insert(adminTasks)
        .values({
          kind: 'credit_note',
          dedupeKey: `credit-note:${refundId}`,
          title: `Wystaw korektę do faktury ${inv.number} (${inv.provider})`,
          details: { orderId, refundId, invoice: inv.number, amountMinor: r.amountMinor },
        })
        .onConflictDoNothing();
      return;
    }
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('credit_note_numbering'))`);
    const now = new Date();
    const prefix = `KOR/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/`;
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(creditNotes)
      .where(sql`${creditNotes.number} like ${`${prefix}%`}`);
    // VAT share of the refund proportional to the invoice (integer minor units).
    const vat =
      inv.totalMinor > 0 ? Math.round((r.amountMinor * inv.vatMinor) / inv.totalMinor) : 0;
    await tx
      .insert(creditNotes)
      .values({
        invoiceId: inv.id,
        orderId,
        refundId,
        number: `${prefix}${String((count?.n ?? 0) + 1).padStart(4, '0')}`,
        provider: 'fake',
        amountMinor: r.amountMinor,
        vatMinor: vat,
        currency: inv.currency,
      })
      .onConflictDoNothing();
  }

  /** Executes a recorded refund at Stripe (idempotency key = refund id). */
  async stripeRefund(tx: Tx, refundId: string): Promise<void> {
    const [row] = await tx
      .select({
        amount: refunds.amountMinor,
        provider: payments.provider,
        ref: payments.providerRef,
      })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .where(eq(refunds.id, refundId))
      .limit(1);
    if (row?.provider !== 'stripe' || !row.ref) return;
    if (!this.stripe) {
      this.log.error({ refundId }, 'Stripe refund needed but STRIPE_SECRET_KEY is missing');
      throw new Error('STRIPE_SECRET_KEY missing for a Stripe refund');
    }
    await this.stripe.refunds.create(
      { payment_intent: row.ref, amount: row.amount },
      { idempotencyKey: `refund:${refundId}` },
    );
  }

  // ------------------------------------------------------------------ compliance
  /** Countries shipped to without a valid EPR registration -> admin task (PPWR). */
  async eprCheck(): Promise<string[]> {
    const rows = await this.handle.db.execute<{ country: string }>(sql`
      select distinct o.country_code as country from shipments s join orders o on o.id = s.order_id
      where s.created_at > now() - interval '12 months'
        and not exists (select 1 from epr_registrations e where e.country_code = o.country_code
          and (e.valid_until is null or e.valid_until >= current_date))`);
    const missing = rows.rows.map((r) => r.country);
    for (const country of missing)
      await this.handle.db
        .insert(adminTasks)
        .values({
          kind: 'epr',
          dedupeKey: `epr:${country}:${new Date().toISOString().slice(0, 7)}`,
          title: `Brak ważnej rejestracji EPR dla kraju ${country}`,
          details: { country },
        })
        .onConflictDoNothing();
    // Registrations expiring within 30 days.
    const expiring = await this.handle.db
      .select()
      .from(eprRegistrations)
      .where(sql`${eprRegistrations.validUntil} between current_date and current_date + 30`);
    for (const e of expiring)
      await this.handle.db
        .insert(adminTasks)
        .values({
          kind: 'epr',
          dedupeKey: `epr-expiry:${e.countryCode}:${e.validUntil ?? ''}`,
          title: `Rejestracja EPR ${e.countryCode} wygasa ${e.validUntil ?? ''}`,
          details: { country: e.countryCode, validUntil: e.validUntil },
        })
        .onConflictDoNothing();
    return missing;
  }

  // ------------------------------------------------------------------ cost report
  /** Weekly e-mail to owners: this month's entered spend vs the budget cap (ADR-0018). */
  async costReport(now = new Date()): Promise<void> {
    const month = now.toISOString().slice(0, 7);
    const [capRow] = await this.handle.db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, 'finance.monthly_budget_cap'))
      .limit(1);
    const cap = (capRow?.value ?? settingsRegistry['finance.monthly_budget_cap'].default) as Record<
      string,
      number
    >;
    const entries = await this.handle.db
      .select()
      .from(costEntries)
      .where(eq(costEntries.month, month));
    const totals = new Map<string, number>();
    for (const e of entries) totals.set(e.currency, (totals.get(e.currency) ?? 0) + e.amountMinor);
    const lines = [...totals].map(([cur, v]) => {
      const limit = cap[cur];
      const pct = limit ? Math.round((v / limit) * 100) : null;
      return `${cur}: ${(v / 100).toFixed(2)}${limit ? ` z ${(limit / 100).toFixed(2)} (${pct}%)` : ''}${pct !== null && pct >= 80 ? ' - UWAGA' : ''}`;
    });
    if (lines.length === 0) lines.push('Brak wpisanych kosztów w tym miesiącu.');
    const owners = await this.handle.db
      .select({ email: staffUsers.email })
      .from(staffUsers)
      .where(and(eq(staffUsers.role, 'owner'), eq(staffUsers.active, true)));
    const brand = await this.brand(this.handle.db);
    for (const o of owners) {
      if (!o.email.includes('.')) continue; // local dev identity (seed@admin) has no mailbox
      await this.send(
        this.handle.db,
        `cost-report:${month}:${now.toISOString().slice(0, 10)}:${o.email}`,
        o.email,
        'cost-report',
        emails.staffReport(brand, `Koszty ${month}`, lines, `${this.env.ADMIN_URL}/cost-dashboard`),
      );
    }
  }

  // --------------------------------------------------------------------- IndexNow
  async indexNow(tx: Tx, productId: string): Promise<void> {
    if (this.env.APP_ENV !== 'production' || !this.env.INDEXNOW_KEY) return;
    const rows = await tx
      .select({ slug: productTranslations.slug, locale: productTranslations.locale })
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId));
    const host = new URL(this.env.APP_URL).host;
    const urlList = rows.map((r) => this.productUrl(r.locale === 'en' ? 'en' : 'pl', r.slug));
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key: this.env.INDEXNOW_KEY,
        keyLocation: `${this.env.APP_URL}/${this.env.INDEXNOW_KEY}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok && res.status !== 202)
      this.log.warn({ status: res.status }, 'IndexNow ping failed');
  }
}
