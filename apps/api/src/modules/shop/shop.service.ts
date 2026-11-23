import {
  type CheckoutInput,
  type CouponRule,
  type Currency,
  type LineStatus,
  PICKUP_POINTS,
  type PricingResult,
  SHIPPING_METHODS,
  assertTransition,
  customerCanCancel,
  estimateDelivery,
  methodsFor,
  priceCart,
  summarizeOrder,
} from '@3dmini/contracts';
import {
  type DbHandle,
  type Executor,
  cartLines,
  carts,
  claims,
  coupons,
  featureFlags,
  inventoryLevels,
  markets,
  mediaAssets,
  orderLineEvents,
  orderLines,
  orders,
  payments,
  productMedia,
  productTranslations,
  products,
  publishEvent,
  refunds,
  shipments,
  stockReservations,
  variantPrices,
  variants,
  vatRates,
  withdrawals,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { hmac, randomToken, safeEqual, sha256 } from '../../common/http.js';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { DB } from '../../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';

export interface CartLineView {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  sku: string;
  scaleMm: number;
  finish: string;
  availability: string;
  productType: string;
  quantity: number;
  available: number | null;
  unitPriceMinor: number | null;
  lineTotalMinor: number;
  posterUrl: string | null;
}

export interface CartView {
  currency: Currency;
  countryCode: string;
  lines: CartLineView[];
  couponCode: string | null;
  pricing: PricingResult;
  freeShippingThresholdMinor: number | null;
  problems: string[];
}

const ACTIVE_PRODUCT = and(
  eq(products.status, 'active'),
  or(isNull(products.publishAt), lte(products.publishAt, sql`now()`)),
  or(isNull(products.unpublishAt), gt(products.unpublishAt, sql`now()`)),
);

/** Storefront commerce (S4-S8): cart, checkout, payments (simulator), orders, returns. */
@Injectable()
export class ShopService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private get db() {
    return this.handle.db;
  }

  async flag(key: string): Promise<boolean> {
    const [row] = await this.db
      .select({ enabled: featureFlags.enabled })
      .from(featureFlags)
      .where(eq(featureFlags.key, key))
      .limit(1);
    return row?.enabled ?? false;
  }

  // ======================================================================= cart
  async findCart(token: string | undefined) {
    if (!token) return null;
    const [cart] = await this.db
      .select()
      .from(carts)
      .where(eq(carts.tokenHash, sha256(token)))
      .limit(1);
    return cart ?? null;
  }

  async ensureCart(token: string | undefined, market: { countryCode: string; currency: Currency }) {
    const existing = await this.findCart(token);
    if (existing) {
      if (existing.currency !== market.currency || existing.countryCode !== market.countryCode) {
        await this.db
          .update(carts)
          .set({ currency: market.currency, countryCode: market.countryCode })
          .where(eq(carts.id, existing.id));
      }
      return { cart: { ...existing, ...market }, token: token ?? '' };
    }
    const raw = randomToken();
    const [cart] = await this.db
      .insert(carts)
      .values({
        tokenHash: sha256(raw),
        countryCode: market.countryCode,
        currency: market.currency,
      })
      .returning();
    if (!cart) throw new Error('cart insert failed');
    return { cart, token: raw };
  }

  private async vatRate(countryCode: string, taxClass: string): Promise<number> {
    const [row] = await this.db
      .select({ rate: vatRates.rateBp })
      .from(vatRates)
      .where(
        and(
          eq(vatRates.countryCode, countryCode === 'PL' ? 'PL' : countryCode),
          eq(vatRates.taxClass, taxClass),
          lte(vatRates.validFrom, sql`current_date`),
        ),
      )
      .orderBy(desc(vatRates.validFrom))
      .limit(1);
    if (row) return row.rate;
    const [pl] = await this.db
      .select({ rate: vatRates.rateBp })
      .from(vatRates)
      .where(and(eq(vatRates.countryCode, 'PL'), eq(vatRates.taxClass, taxClass)))
      .orderBy(desc(vatRates.validFrom))
      .limit(1);
    return pl?.rate ?? 2300;
  }

  private async coupon(code: string | null, currency: Currency): Promise<CouponRule | null> {
    if (!code) return null;
    const [c] = await this.db
      .select()
      .from(coupons)
      .where(
        and(
          eq(coupons.code, code),
          eq(coupons.active, true),
          or(isNull(coupons.startsAt), lte(coupons.startsAt, sql`now()`)),
          or(isNull(coupons.endsAt), gt(coupons.endsAt, sql`now()`)),
          or(isNull(coupons.usageLimit), sql`${coupons.usedCount} < ${coupons.usageLimit}`),
        ),
      )
      .limit(1);
    if (!c) return null;
    return {
      code: c.code,
      kind: c.kind as 'percent' | 'fixed',
      value: c.value,
      currency: (c.currency as Currency | null) ?? (c.kind === 'fixed' ? currency : null),
      minSubtotalMinor: c.minSubtotalMinor,
    };
  }

  async cartView(
    cart: { id: string; currency: string; countryCode: string; couponCode: string | null },
    opts: { shippingMethodId?: string | undefined; cod?: boolean } = {},
  ): Promise<CartView> {
    const currency = cart.currency as Currency;
    const rows = await this.db
      .select({
        variantId: cartLines.variantId,
        quantity: cartLines.quantity,
        productId: products.id,
        productSlug: productTranslations.slug,
        name: productTranslations.name,
        sku: variants.sku,
        scaleMm: variants.scaleMm,
        finish: variants.finish,
        taxClass: variants.taxClass,
        availability: products.availability,
        productType: products.productType,
        status: products.status,
        onHand: inventoryLevels.onHand,
        reserved: inventoryLevels.reserved,
        amountMinor: variantPrices.amountMinor,
        posterUrl: sql<
          string | null
        >`(select m.url from ${productMedia} pm join ${mediaAssets} m on m.id = pm.media_id where pm.product_id = ${products.id} and m.kind = 'poster' order by pm.position limit 1)`,
      })
      .from(cartLines)
      .innerJoin(variants, eq(variants.id, cartLines.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, 'pl')),
      )
      .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .leftJoin(
        variantPrices,
        and(eq(variantPrices.variantId, variants.id), eq(variantPrices.currency, currency)),
      )
      .where(eq(cartLines.cartId, cart.id))
      .orderBy(asc(cartLines.addedAt));
    const problems: string[] = [];
    const sellable = rows.filter((r) => {
      if (r.status !== 'active' || r.amountMinor === null) {
        problems.push(`${r.sku}: unavailable`);
        return false;
      }
      return true;
    });
    const lines = await Promise.all(
      sellable.map(async (r) => ({
        variantId: r.variantId,
        quantity: r.quantity,
        unitGrossMinor: r.amountMinor ?? 0,
        vatRateBp: await this.vatRate(cart.countryCode, r.taxClass),
      })),
    );
    const settings = this.settings.all();
    const methods = methodsFor(cart.countryCode, await this.euCountries());
    const method =
      methods.find((m) => m.id === opts.shippingMethodId) ??
      [...methods].sort((a, b) => (a.priceMinor[currency] ?? 0) - (b.priceMinor[currency] ?? 0))[0];
    const threshold = settings['shipping.free_threshold'][currency] ?? null;
    const pricing = priceCart({
      currency,
      lines,
      coupon: await this.coupon(cart.couponCode, currency),
      shippingMinor: method?.priceMinor[currency] ?? 0,
      freeShippingThresholdMinor: threshold,
      codFeeMinor: opts.cod ? (settings['cod.fee'][currency] ?? 0) : 0,
      taxRegime: settings['tax.regime'],
    });
    return {
      currency,
      countryCode: cart.countryCode,
      couponCode: cart.couponCode,
      freeShippingThresholdMinor: threshold,
      problems,
      pricing,
      lines: rows.map((r) => ({
        variantId: r.variantId,
        productId: r.productId,
        productSlug: r.productSlug,
        name: r.name,
        sku: r.sku,
        scaleMm: r.scaleMm,
        finish: r.finish,
        availability: r.availability,
        productType: r.productType,
        quantity: r.quantity,
        available:
          r.availability === 'in_stock' ? Math.max(0, (r.onHand ?? 0) - (r.reserved ?? 0)) : null,
        unitPriceMinor: r.amountMinor,
        lineTotalMinor: pricing.lines.find((l) => l.variantId === r.variantId)?.totalMinor ?? 0,
        posterUrl: r.posterUrl,
      })),
    };
  }

  private async euCountries(): Promise<string[]> {
    const rows = await this.db
      .select({ c: markets.countryCode })
      .from(markets)
      .where(eq(markets.currency, 'EUR'));
    return rows.map((r) => r.c);
  }

  async setLine(
    cartId: string,
    variantId: string,
    quantity: number,
    mode: 'add' | 'set',
  ): Promise<void> {
    const [v] = await this.db
      .select({
        id: variants.id,
        productType: products.productType,
        availability: products.availability,
        onHand: inventoryLevels.onHand,
        reserved: inventoryLevels.reserved,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, variants.id))
      .where(and(eq(variants.id, variantId), ACTIVE_PRODUCT))
      .limit(1);
    if (!v)
      throw ProblemException.notFound('Product variant is not available').withCode(
        'variant_unavailable',
      );
    const [current] = await this.db
      .select({ q: cartLines.quantity })
      .from(cartLines)
      .where(and(eq(cartLines.cartId, cartId), eq(cartLines.variantId, variantId)))
      .limit(1);
    let next = mode === 'add' ? (current?.q ?? 0) + quantity : quantity;
    if (next <= 0) {
      await this.db
        .delete(cartLines)
        .where(and(eq(cartLines.cartId, cartId), eq(cartLines.variantId, variantId)));
      return;
    }
    if (v.productType === 'limited') {
      const cap = this.settings.get('drops.max_units_per_customer');
      if (next > cap)
        throw ProblemException.unprocessable(`Limited edition: max ${cap} per customer`).withCode(
          'edition_cap',
        );
    }
    if (v.availability === 'in_stock') {
      const available = Math.max(0, (v.onHand ?? 0) - (v.reserved ?? 0));
      if (available === 0) throw ProblemException.conflict('Out of stock').withCode('out_of_stock');
      next = Math.min(next, available);
    }
    next = Math.min(next, 20);
    await this.db
      .insert(cartLines)
      .values({ cartId, variantId, quantity: next })
      .onConflictDoUpdate({
        target: [cartLines.cartId, cartLines.variantId],
        set: { quantity: next },
      });
  }

  async setCoupon(cartId: string, code: string | null): Promise<boolean> {
    if (code) {
      const [cart] = await this.db
        .select({ currency: carts.currency })
        .from(carts)
        .where(eq(carts.id, cartId))
        .limit(1);
      const rule = await this.coupon(code, (cart?.currency ?? 'PLN') as Currency);
      if (!rule) return false;
    }
    await this.db.update(carts).set({ couponCode: code }).where(eq(carts.id, cartId));
    return true;
  }

  // =================================================================== checkout
  async checkoutOptions(cart: {
    id: string;
    currency: string;
    countryCode: string;
    couponCode: string | null;
  }) {
    const view = await this.cartView(cart);
    const currency = cart.currency as Currency;
    const settings = this.settings.all();
    const methods = methodsFor(cart.countryCode, await this.euCountries());
    const lead = settings['fulfillment.lead_time_days'];
    const leadDays = Math.max(
      0,
      ...view.lines.map((l) =>
        l.availability === 'made_to_order'
          ? lead.made_to_order
          : l.finish === 'painted' && l.availability !== 'in_stock'
            ? lead.painting
            : lead.in_stock,
      ),
    );
    const codEnabled = await this.flag('payments.cod.enabled');
    const codMax = settings['cod.max_order_value'][currency];
    return {
      currency,
      countryCode: cart.countryCode,
      checkoutEnabled: await this.flag('checkout.enabled'),
      shipping: methods.map((m) => {
        const eta = estimateDelivery({
          now: new Date(),
          cutoff: settings['fulfillment.daily_cutoff'],
          leadTimeDays: leadDays,
          transitMinDays: m.transitDays[0],
          transitMaxDays: m.transitDays[1],
        });
        return {
          id: m.id,
          carrier: m.carrier,
          label: m.labels,
          pickupPoint: m.pickupPoint,
          priceMinor: view.pricing.freeShipping ? 0 : (m.priceMinor[currency] ?? 0),
          codAllowed: m.codAllowed,
          eta,
        };
      }),
      pickupPoints: PICKUP_POINTS,
      payment: {
        card: true,
        blik: currency === 'PLN',
        p24: currency === 'PLN',
        cod:
          codEnabled &&
          settings['cod.countries'].includes(cart.countryCode) &&
          (codMax === undefined || view.pricing.totalMinor <= codMax),
        codFeeMinor: settings['cod.fee'][currency] ?? 0,
      },
      provider: 'simulator' as const,
    };
  }

  async checkout(
    cart: { id: string; currency: string; countryCode: string; couponCode: string | null },
    input: CheckoutInput,
    customerId: string | null,
  ) {
    if (!(await this.flag('checkout.enabled')))
      throw ProblemException.unprocessable('Checkout is temporarily disabled').withCode(
        'checkout_disabled',
      );
    if (await this.flag('maintenance.mode'))
      throw ProblemException.unprocessable('The shop is in maintenance mode').withCode(
        'maintenance',
      );
    if (input.address.countryCode !== cart.countryCode) {
      throw ProblemException.unprocessable(
        'Delivery country differs from the selected market - confirm the country in the header first',
        [{ path: 'address.countryCode', message: 'market mismatch' }],
      ).withCode('market_mismatch');
    }
    const currency = cart.currency as Currency;
    const settings = this.settings.all();
    const method = methodsFor(cart.countryCode, await this.euCountries()).find(
      (m) => m.id === input.shippingMethod,
    );
    if (!method)
      throw ProblemException.validation([
        { path: 'shippingMethod', message: 'not available for this country' },
      ]);
    const pickup = method.pickupPoint
      ? PICKUP_POINTS.find((p) => p.id === input.pickupPointId && p.carrier === method.carrier)
      : null;
    if (method.pickupPoint && !pickup)
      throw ProblemException.validation([
        { path: 'pickupPointId', message: 'choose a pickup point' },
      ]);
    const cod = input.paymentMethod === 'cod';
    const view = await this.cartView(cart, { shippingMethodId: method.id, cod });
    if (view.lines.length === 0 || view.problems.length > 0)
      throw ProblemException.unprocessable(
        'Cart is empty or contains unavailable items',
        view.problems.map((p) => ({ path: 'cart', message: p })),
      ).withCode('cart_invalid');
    if (cod) {
      const options = await this.checkoutOptions(cart);
      if (!method.codAllowed || !options.payment.cod)
        throw ProblemException.unprocessable(
          'Cash on delivery is not available for this order',
        ).withCode('cod_unavailable');
    }
    if ((input.paymentMethod === 'blik' || input.paymentMethod === 'p24') && currency !== 'PLN') {
      throw ProblemException.unprocessable(
        'BLIK and Przelewy24 are available only in PLN',
      ).withCode('payment_method_unavailable');
    }
    const lead = settings['fulfillment.lead_time_days'];
    const leadDays = Math.max(
      0,
      ...view.lines.map((l) =>
        l.availability === 'made_to_order' ? lead.made_to_order : lead.in_stock,
      ),
    );
    const eta = estimateDelivery({
      now: new Date(),
      cutoff: settings['fulfillment.daily_cutoff'],
      leadTimeDays: leadDays,
      transitMinDays: method.transitDays[0],
      transitMaxDays: method.transitDays[1],
    });
    const lookupToken = randomToken(24);
    const ttlMinutes = settings['inventory.reservation_ttl_minutes'];

    const result = await this.db.transaction(async (tx) => {
      // Reserve stock in ascending variant order (ADR-0010): conditional update, never oversells.
      const stocked = view.lines
        .filter((l) => l.availability === 'in_stock')
        .sort((a, b) => a.variantId.localeCompare(b.variantId));
      for (const l of stocked) {
        const ok = await tx
          .update(inventoryLevels)
          .set({ reserved: sql`${inventoryLevels.reserved} + ${l.quantity}` })
          .where(
            and(
              eq(inventoryLevels.variantId, l.variantId),
              sql`${inventoryLevels.onHand} - ${inventoryLevels.reserved} >= ${l.quantity}`,
            ),
          )
          .returning({ v: inventoryLevels.variantId });
        if (ok.length === 0)
          throw ProblemException.conflict(
            `Not enough stock for ${l.sku} - update the cart`,
          ).withCode('insufficient_stock');
      }
      if (view.pricing.couponApplied) {
        const used = await tx
          .update(coupons)
          .set({ usedCount: sql`${coupons.usedCount} + 1` })
          .where(
            and(
              eq(coupons.code, view.pricing.couponApplied),
              or(isNull(coupons.usageLimit), sql`${coupons.usedCount} < ${coupons.usageLimit}`),
            ),
          )
          .returning({ code: coupons.code });
        if (used.length === 0)
          throw ProblemException.conflict('Coupon is no longer available').withCode(
            'coupon_unavailable',
          );
      }
      const [seq] = (
        await tx.execute<{ n: string }>(sql`select nextval('order_number_seq')::text as n`)
      ).rows;
      const number = `3DM-${new Date().getFullYear()}-${seq?.n ?? '0'}`;
      const status: LineStatus = cod ? 'awaiting_cod' : 'pending_payment';
      const [order] = await tx
        .insert(orders)
        .values({
          number,
          customerId,
          email: input.email.toLowerCase(),
          phone: input.phone ?? null,
          locale: input.locale,
          status,
          countryCode: cart.countryCode,
          currency,
          taxRegime: settings['tax.regime'],
          subtotalMinor: view.pricing.subtotalMinor,
          discountMinor: view.pricing.discountMinor,
          shippingMinor: view.pricing.shippingMinor,
          codFeeMinor: view.pricing.codFeeMinor,
          totalMinor: view.pricing.totalMinor,
          vatMinor: view.pricing.vatMinor,
          couponCode: view.pricing.couponApplied,
          shippingMethod: method.id,
          pickupPoint: pickup ?? null,
          shippingAddress: input.address,
          billing: input.invoice ?? null,
          paymentMethod: input.paymentMethod,
          etaFrom: eta.from,
          etaTo: eta.to,
          lookupTokenHash: sha256(lookupToken),
          consents: {
            terms: true,
            marketing: input.consents.marketing,
            at: new Date().toISOString(),
          },
          attribution: input.attribution ?? null,
        })
        .returning({ id: orders.id });
      if (!order) throw new Error('order insert failed');
      for (const l of view.lines) {
        const priced = view.pricing.lines.find((p) => p.variantId === l.variantId);
        if (!priced) continue;
        const [line] = await tx
          .insert(orderLines)
          .values({
            orderId: order.id,
            variantId: l.variantId,
            productId: l.productId,
            sku: l.sku,
            name: l.name,
            scaleMm: l.scaleMm,
            finish: l.finish,
            availability: l.availability,
            quantity: l.quantity,
            unitPriceMinor: priced.unitGrossMinor,
            discountMinor: priced.discountMinor,
            totalMinor: priced.totalMinor,
            vatRateBp: priced.vatRateBp,
            vatMinor: priced.vatMinor,
            status,
          })
          .returning({ id: orderLines.id });
        if (line)
          await tx
            .insert(orderLineEvents)
            .values({ lineId: line.id, fromStatus: null, toStatus: status, actor: 'customer' });
        if (l.availability === 'in_stock') {
          await tx.insert(stockReservations).values({
            orderId: order.id,
            variantId: l.variantId,
            quantity: l.quantity,
            expiresAt: sql`now() + make_interval(mins => ${ttlMinutes})`,
            status: 'active',
          });
        }
      }
      if (cod) await this.commitReservations(tx, order.id);
      const [payment] = await tx
        .insert(payments)
        .values({
          orderId: order.id,
          provider: cod ? 'cod' : 'simulator',
          method: input.paymentMethod,
          amountMinor: view.pricing.totalMinor,
          currency,
        })
        .returning({ id: payments.id });
      if (!payment) throw new Error('payment insert failed');
      await tx.delete(cartLines).where(eq(cartLines.cartId, cart.id));
      await tx.update(carts).set({ couponCode: null }).where(eq(carts.id, cart.id));
      await publishEvent(tx, 'orders.order_placed', order.id, { orderId: order.id });
      return { orderId: order.id, number, paymentId: payment.id };
    });
    return {
      orderId: result.orderId,
      number: result.number,
      lookupToken,
      payment: cod
        ? null
        : {
            id: result.paymentId,
            url: this.simulatorUrl(result.paymentId),
          },
    };
  }

  /** Stock leaves the shelf: reserved -> sold (on_hand and reserved both decrease). */
  private async commitReservations(tx: Executor, orderId: string): Promise<void> {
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

  // =================================================================== payments
  settingNumber(key: 'checkout.stripe_session_expiry_minutes'): number {
    return this.settings.get(key);
  }

  simulatorUrl(paymentId: string): string {
    return `/platnosc/${paymentId}?s=${this.paymentSignature(paymentId)}`;
  }

  paymentSignature(paymentId: string): string {
    return hmac(this.env.APP_SECRET, `pay:${paymentId}`).slice(0, 32);
  }

  async paymentForSimulator(paymentId: string, signature: string) {
    if (!safeEqual(signature, this.paymentSignature(paymentId)))
      throw ProblemException.notFound('Payment not found').withCode('payment_not_found');
    const [row] = await this.db
      .select({
        id: payments.id,
        status: payments.status,
        method: payments.method,
        amountMinor: payments.amountMinor,
        currency: payments.currency,
        orderNumber: orders.number,
        orderId: orders.id,
        email: orders.email,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(eq(payments.id, paymentId))
      .limit(1);
    if (!row) throw ProblemException.notFound('Payment not found').withCode('payment_not_found');
    return row;
  }

  /**
   * Payment simulator outcome - the local stand-in for the Stripe webhook (signed). Idempotent:
   * a second "success" for the same payment changes nothing.
   */
  async completePayment(
    paymentId: string,
    signature: string,
    outcome: 'success' | 'failure',
  ): Promise<{ orderNumber: string; status: string }> {
    const p = await this.paymentForSimulator(paymentId, signature);
    if (outcome === 'failure') {
      await this.failPayment(paymentId, 'declined_by_simulator');
      return { orderNumber: p.orderNumber, status: 'failed' };
    }
    await this.db.transaction(async (tx) => {
      await this.settlePayment(tx, paymentId, `sim_${paymentId.slice(0, 8)}`);
    });
    return { orderNumber: p.orderNumber, status: 'succeeded' };
  }

  /** Marks a pending payment failed (simulator or Stripe webhook). Idempotent. */
  async failPayment(paymentId: string, reason: string, tx?: Executor): Promise<void> {
    const run = async (t: Executor) => {
      const updated = await t
        .update(payments)
        .set({ status: 'failed', failureReason: reason.slice(0, 200) })
        .where(and(eq(payments.id, paymentId), eq(payments.status, 'pending')))
        .returning({ orderId: payments.orderId });
      const row = updated[0];
      if (row)
        await publishEvent(t, 'payments.payment_failed', row.orderId, {
          orderId: row.orderId,
          paymentId,
          reason: reason.slice(0, 200),
        });
    };
    if (tx) await run(tx);
    else await this.db.transaction(run);
  }

  /**
   * Captured payment: commits reservations, moves lines to paid (or backordered when the
   * reservation expired and stock is gone) and publishes payment_succeeded. Idempotent - a
   * second call for the same payment changes nothing (row lock + status check).
   */
  async settlePayment(tx: Executor, paymentId: string, providerRef: string): Promise<boolean> {
    const locked = await tx.execute<{ status: string; order_id: string }>(
      sql`select status, order_id from payments where id = ${paymentId} for update`,
    );
    const row = locked.rows[0];
    if (row?.status !== 'pending') return false;
    const orderId = row.order_id;
    await tx
      .update(payments)
      .set({ status: 'succeeded', providerRef })
      .where(eq(payments.id, paymentId));
    await tx.update(orders).set({ paidAt: new Date() }).where(eq(orders.id, orderId));
    const expired = await tx
      .select()
      .from(stockReservations)
      .where(and(eq(stockReservations.orderId, orderId), eq(stockReservations.status, 'released')));
    await this.commitReservations(tx, orderId);
    const lines = await tx
      .select()
      .from(orderLines)
      .where(and(eq(orderLines.orderId, orderId), eq(orderLines.status, 'pending_payment')));
    for (const line of lines) {
      let to: LineStatus = 'paid';
      // Reservation expired before payment: take stock again if possible, else backorder.
      if (expired.some((r) => r.variantId === line.variantId)) {
        const took = await tx
          .update(inventoryLevels)
          .set({ onHand: sql`${inventoryLevels.onHand} - ${line.quantity}` })
          .where(
            and(
              eq(inventoryLevels.variantId, line.variantId),
              sql`${inventoryLevels.onHand} - ${inventoryLevels.reserved} >= ${line.quantity}`,
            ),
          )
          .returning();
        if (took.length === 0) to = 'backordered';
      }
      await this.moveLine(tx, line.id, orderId, 'pending_payment', to, 'payment');
    }
    // A late payment for an order the sweeper already cancelled is kept and refunded by staff.
    await this.refreshOrderStatus(tx, orderId);
    await publishEvent(tx, 'payments.payment_succeeded', orderId, { orderId, paymentId });
    return true;
  }

  async moveLine(
    tx: Executor,
    lineId: string,
    orderId: string,
    from: LineStatus,
    to: LineStatus,
    actor: string,
    note?: string,
  ): Promise<void> {
    assertTransition(from, to);
    await tx.update(orderLines).set({ status: to }).where(eq(orderLines.id, lineId));
    await tx
      .insert(orderLineEvents)
      .values({ lineId, fromStatus: from, toStatus: to, actor, note: note ?? null });
    await publishEvent(tx, 'orders.order_line_status_changed', orderId, {
      orderId,
      lineId,
      from,
      to,
    });
  }

  async refreshOrderStatus(tx: Executor, orderId: string): Promise<void> {
    const lines = await tx
      .select({ status: orderLines.status })
      .from(orderLines)
      .where(eq(orderLines.orderId, orderId));
    const status = summarizeOrder(lines.map((l) => l.status as LineStatus));
    await tx
      .update(orders)
      .set({ status, ...(status === 'cancelled' ? { cancelledAt: new Date() } : {}) })
      .where(eq(orders.id, orderId));
  }

  /** New simulator payment for a pending order while its reservation is still alive. */
  async retryPayment(orderId: string) {
    return this.db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (order?.status !== 'pending_payment')
        throw ProblemException.conflict('This order does not need a payment').withCode(
          'payment_not_needed',
        );
      await tx
        .update(payments)
        .set({ status: 'cancelled' })
        .where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending')));
      const [payment] = await tx
        .insert(payments)
        .values({
          orderId,
          provider: 'simulator',
          method: order.paymentMethod,
          amountMinor: order.totalMinor,
          currency: order.currency,
        })
        .returning({ id: payments.id });
      if (!payment) throw new Error('payment insert failed');
      return {
        id: payment.id,
        url: this.simulatorUrl(payment.id),
      };
    });
  }

  // ===================================================================== orders
  async findOrder(
    number: string,
    auth: {
      token?: string | undefined;
      email?: string | undefined;
      customerId?: string | null | undefined;
    },
  ) {
    const [order] = await this.db.select().from(orders).where(eq(orders.number, number)).limit(1);
    if (!order) throw ProblemException.notFound('Order not found').withCode('order_not_found');
    const ok =
      (auth.token && safeEqual(sha256(auth.token), order.lookupTokenHash)) ||
      (auth.email && auth.email.toLowerCase() === order.email) ||
      (auth.customerId && auth.customerId === order.customerId);
    // Same answer for "wrong email" and "no such order": no enumeration (threat model T8).
    if (!ok) throw ProblemException.notFound('Order not found').withCode('order_not_found');
    return order;
  }

  async orderView(order: typeof orders.$inferSelect) {
    const [lines, pays, ships, wds, cls] = await Promise.all([
      this.db
        .select()
        .from(orderLines)
        .where(eq(orderLines.orderId, order.id))
        .orderBy(asc(orderLines.createdAt)),
      this.db
        .select()
        .from(payments)
        .where(eq(payments.orderId, order.id))
        .orderBy(desc(payments.createdAt)),
      this.db.select().from(shipments).where(eq(shipments.orderId, order.id)),
      this.db.select().from(withdrawals).where(eq(withdrawals.orderId, order.id)),
      this.db
        .select({
          id: claims.id,
          lineId: claims.lineId,
          kind: claims.kind,
          status: claims.status,
          resolution: claims.resolution,
          createdAt: claims.createdAt,
        })
        .from(claims)
        .where(eq(claims.orderId, order.id)),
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
    const deliveredAt =
      ships
        .map((s) => s.deliveredAt)
        .filter((d): d is Date => d !== null)
        .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    const period = this.settings.get('withdrawal.period_days');
    const withdrawUntil = deliveredAt
      ? new Date(deliveredAt.getTime() + period * 86_400_000)
      : null;
    const statuses = lines.map((l) => l.status as LineStatus);
    const latestPayment = pays[0];
    return {
      id: order.id,
      number: order.number,
      email: order.email,
      status: order.status,
      createdAt: order.createdAt,
      currency: order.currency,
      locale: order.locale,
      totals: {
        subtotalMinor: order.subtotalMinor,
        discountMinor: order.discountMinor,
        shippingMinor: order.shippingMinor,
        codFeeMinor: order.codFeeMinor,
        vatMinor: order.vatMinor,
        totalMinor: order.totalMinor,
      },
      couponCode: order.couponCode,
      taxRegime: order.taxRegime,
      shipping: {
        method: SHIPPING_METHODS.find((m) => m.id === order.shippingMethod)?.labels ?? {
          pl: order.shippingMethod,
          en: order.shippingMethod,
        },
        pickupPoint: order.pickupPoint,
        address: order.shippingAddress,
        etaFrom: order.etaFrom,
        etaTo: order.etaTo,
      },
      billing: order.billing,
      paymentMethod: order.paymentMethod,
      payment: latestPayment
        ? { status: latestPayment.status, method: latestPayment.method }
        : null,
      lines: lines.map((l) => ({
        id: l.id,
        name: l.name,
        sku: l.sku,
        scaleMm: l.scaleMm,
        finish: l.finish,
        quantity: l.quantity,
        totalMinor: l.totalMinor,
        status: l.status,
        editionNumber: l.editionNumber,
        events: events.filter((e) => e.lineId === l.id).map((e) => ({ to: e.toStatus, at: e.at })),
        canWithdraw:
          l.status === 'delivered' &&
          withdrawUntil !== null &&
          withdrawUntil.getTime() > Date.now(),
        canClaim: l.status === 'delivered' || l.status === 'shipped',
      })),
      shipments: ships.map((s) => ({
        carrier: s.carrier,
        trackingNumber: s.trackingNumber,
        status: s.status,
        shippedAt: s.shippedAt,
        deliveredAt: s.deliveredAt,
      })),
      withdrawals: wds.map((w) => ({
        id: w.id,
        lineIds: w.lineIds,
        statementAt: w.statementAt,
        status: w.status,
      })),
      claims: cls,
      withdrawUntil,
      can: {
        pay: order.status === 'pending_payment',
        cancel: customerCanCancel(statuses),
        invoice: order.paidAt !== null || order.paymentMethod === 'cod',
      },
    };
  }

  async cancelByCustomer(order: typeof orders.$inferSelect): Promise<void> {
    await this.db.transaction(async (tx) => {
      const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, order.id));
      if (!customerCanCancel(lines.map((l) => l.status as LineStatus)))
        throw ProblemException.conflict(
          'Order is already in production or packing - it can no longer be cancelled',
        ).withCode('order_not_cancellable');
      await this.cancelOrderTx(tx, order.id, 'customer');
    });
  }

  /** Cancels all cancellable lines, returns stock and refunds a captured payment (simulator). */
  async cancelOrderTx(
    tx: Executor,
    orderId: string,
    by: 'customer' | 'staff' | 'system',
  ): Promise<void> {
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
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
        await tx
          .update(inventoryLevels)
          .set({ onHand: sql`${inventoryLevels.onHand} + ${r.quantity}` })
          .where(eq(inventoryLevels.variantId, r.variantId));
      }
      if (r.status !== 'released')
        await tx
          .update(stockReservations)
          .set({ status: 'released', settledAt: new Date() })
          .where(eq(stockReservations.id, r.id));
    }
    for (const l of lines) {
      if (l.status !== 'cancelled')
        await this.moveLine(tx, l.id, orderId, l.status as LineStatus, 'cancelled', by);
    }
    const captured = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.status, 'succeeded')));
    for (const p of captured) {
      const [refund] = await tx
        .insert(refunds)
        .values({
          paymentId: p.id,
          orderId,
          amountMinor: p.amountMinor,
          reason: `order cancelled by ${by}`,
          actor: by,
        })
        .returning({ id: refunds.id });
      await tx.update(payments).set({ status: 'refunded' }).where(eq(payments.id, p.id));
      if (refund)
        await publishEvent(tx, 'payments.refund_issued', orderId, {
          orderId,
          refundId: refund.id,
          amountMinor: p.amountMinor,
        });
    }
    await tx
      .update(payments)
      .set({ status: 'cancelled' })
      .where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending')));
    await tx
      .update(orders)
      .set({ status: 'cancelled', cancelledAt: new Date() })
      .where(eq(orders.id, orderId));
    await publishEvent(tx, 'orders.order_cancelled', orderId, { orderId, by });
  }

  /** Withdrawal function (Art. 11a CRD): statement stored append-only, lines -> return_requested. */
  async withdraw(
    order: typeof orders.$inferSelect,
    input: { lineIds: string[]; name: string; email: string; reason?: string | undefined },
  ) {
    const view = await this.orderView(order);
    const eligible = new Set(view.lines.filter((l) => l.canWithdraw).map((l) => l.id));
    if (input.lineIds.some((id) => !eligible.has(id)))
      throw ProblemException.unprocessable(
        'Selected items cannot be withdrawn (not delivered or the 14-day period has passed)',
      ).withCode('withdrawal_not_allowed');
    return this.db.transaction(async (tx) => {
      const [w] = await tx
        .insert(withdrawals)
        .values({
          orderId: order.id,
          lineIds: input.lineIds,
          name: input.name,
          email: input.email.toLowerCase(),
          reason: input.reason ?? null,
        })
        .returning();
      if (!w) throw new Error('withdrawal insert failed');
      for (const id of input.lineIds)
        await this.moveLine(
          tx,
          id,
          order.id,
          'delivered',
          'return_requested',
          'customer',
          'withdrawal',
        );
      await this.refreshOrderStatus(tx, order.id);
      await publishEvent(tx, 'returns.withdrawal_submitted', order.id, {
        orderId: order.id,
        withdrawalId: w.id,
      });
      return { id: w.id, statementAt: w.statementAt };
    });
  }

  /** One-time code the customer writes on paper next to the item in claim photos (valid today). */
  claimCode(orderId: string, lineId: string, date = new Date()): string {
    const day = date.toISOString().slice(0, 10);
    return hmac(this.env.APP_SECRET, `claim:${orderId}:${lineId}:${day}`)
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 6)
      .toUpperCase();
  }

  async submitClaim(
    order: typeof orders.$inferSelect,
    input: { lineId: string; kind: string; description: string; verificationCode: string },
  ) {
    const [line] = await this.db
      .select()
      .from(orderLines)
      .where(and(eq(orderLines.id, input.lineId), eq(orderLines.orderId, order.id)))
      .limit(1);
    if (!line || !['shipped', 'delivered'].includes(line.status))
      throw ProblemException.unprocessable('This item cannot be claimed yet').withCode(
        'claim_not_allowed',
      );
    const yesterday = new Date(Date.now() - 86_400_000);
    if (
      input.verificationCode !== this.claimCode(order.id, line.id) &&
      input.verificationCode !== this.claimCode(order.id, line.id, yesterday)
    ) {
      throw ProblemException.unprocessable(
        'Verification code does not match - generate a new code and retake the photos',
        [{ path: 'verificationCode', message: 'invalid' }],
      ).withCode('claim_code_mismatch');
    }
    const [{ n } = { n: 0 }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(claims)
      .innerJoin(orders, eq(orders.id, claims.orderId))
      .where(eq(orders.email, order.email));
    const riskScore = Math.min(100, n * 25 + (input.kind === 'transit_damage' ? 10 : 0));
    return this.db.transaction(async (tx) => {
      const [c] = await tx
        .insert(claims)
        .values({
          orderId: order.id,
          lineId: line.id,
          kind: input.kind,
          description: input.description,
          verificationCode: input.verificationCode,
          riskScore,
        })
        .returning({ id: claims.id });
      if (!c) throw new Error('claim insert failed');
      await publishEvent(tx, 'returns.claim_submitted', order.id, {
        orderId: order.id,
        claimId: c.id,
      });
      return c;
    });
  }
}
