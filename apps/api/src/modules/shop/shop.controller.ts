import { randomUUID } from 'node:crypto';
import {
  type Currency,
  cartLineInputSchema,
  cartQuantitySchema,
  checkoutInputSchema,
  claimInputSchema,
  couponInputSchema,
  magicLinkRequestSchema,
  magicLinkVerifySchema,
  orderLookupSchema,
  ticketInputSchema,
  withdrawalInputSchema,
} from '@3dmini/contracts';
import { type DbHandle, claims, invoices, orderLines } from '@3dmini/db';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import sharp, { type Metadata } from 'sharp';
import { z } from 'zod';
import {
  RateLimit,
  RateLimitGuard,
  clearCookie,
  clientIp,
  readCookie,
  setCookie,
  verifyTurnstile,
} from '../../common/http.js';
import { IdempotencyService } from '../../common/idempotency.service.js';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { DB } from '../../database/database.module.js';
import { AuthService } from '../identity/auth.service.js';
import { MarketsService } from '../markets/markets.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StorageService } from '../storage/storage.service.js';
import { SupportService } from '../support/support.service.js';
import { renderInvoiceHtml } from './invoice.js';
import { PaymentsService } from '../payments/payments.service.js';
import { ShopService } from './shop.service.js';

const CART_MAX_AGE = 60 * 60 * 24 * 30;
const id = z.uuid();
const orderNumber = z.string().regex(/^3DM-\d{4}-\d{1,9}$/);
const tokenQuery = z
  .object({ t: z.string().max(64).optional(), email: z.email().optional() })
  .strict();
const signedQuery = z.object({ s: z.string().max(64) }).strict();

/** Public storefront API: cart, checkout, payments simulator, orders, returns, account, support. */
@Controller()
@UseGuards(RateLimitGuard)
export class ShopController {
  constructor(
    @Inject(ShopService) private readonly shop: ShopService,
    @Inject(MarketsService) private readonly marketsService: MarketsService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SupportService) private readonly support: SupportService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
  ) {}

  private async cart(req: FastifyRequest, reply: FastifyReply, create: boolean) {
    const token = readCookie(this.env, req, 'cart');
    const market = await this.marketsService.forRequest(req);
    if (!create) {
      const existing = await this.shop.findCart(token);
      return existing
        ? { ...existing, countryCode: market.countryCode, currency: market.currency }
        : null;
    }
    const { cart, token: raw } = await this.shop.ensureCart(token, {
      countryCode: market.countryCode,
      currency: market.currency,
    });
    if (raw && raw !== token) setCookie(this.env, reply, 'cart', raw, CART_MAX_AGE);
    return cart;
  }

  private emptyCart(currency: Currency, countryCode: string) {
    return {
      currency,
      countryCode,
      lines: [],
      couponCode: null,
      problems: [],
      freeShippingThresholdMinor: this.settings.all()['shipping.free_threshold'][currency] ?? null,
      pricing: {
        currency,
        lines: [],
        subtotalMinor: 0,
        discountMinor: 0,
        couponApplied: null,
        couponRejected: null,
        shippingMinor: 0,
        freeShipping: false,
        remainingToFreeShippingMinor: null,
        codFeeMinor: 0,
        vatMinor: 0,
        totalMinor: 0,
      },
    };
  }

  // ------------------------------------------------------------------------ cart
  @Get('cart')
  @Header('cache-control', 'no-store')
  async getCart(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const cart = await this.cart(req, reply, false);
    if (!cart) {
      const market = await this.marketsService.forRequest(req);
      return this.emptyCart(market.currency, market.countryCode);
    }
    return this.shop.cartView(cart);
  }

  @Post('cart/lines')
  @HttpCode(200)
  @RateLimit('cart', 120)
  async addLine(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({ schema: cartLineInputSchema }) body: z.infer<typeof cartLineInputSchema>,
  ) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    await this.shop.setLine(cart.id, body.variantId, body.quantity, 'add');
    return this.shop.cartView(cart);
  }

  @Put('cart/lines/:variantId')
  @RateLimit('cart', 120)
  async setLine(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Param('variantId', { schema: id }) variantId: string,
    @Body({ schema: cartQuantitySchema }) body: z.infer<typeof cartQuantitySchema>,
  ) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    await this.shop.setLine(cart.id, variantId, body.quantity, 'set');
    return this.shop.cartView(cart);
  }

  @Delete('cart/lines/:variantId')
  async removeLine(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Param('variantId', { schema: id }) variantId: string,
  ) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    await this.shop.setLine(cart.id, variantId, 0, 'set');
    return this.shop.cartView(cart);
  }

  /** Coupon brute force protection: low rate limit + uniform answer (threat model T2). */
  @Post('cart/coupon')
  @HttpCode(200)
  @RateLimit('coupon', 10)
  async coupon(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({ schema: couponInputSchema }) body: z.infer<typeof couponInputSchema>,
  ) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    const ok = await this.shop.setCoupon(cart.id, body.code);
    if (!ok)
      throw ProblemException.unprocessable('This code is invalid or no longer active').withCode(
        'coupon_invalid',
      );
    return this.shop.cartView({ ...cart, couponCode: body.code });
  }

  @Delete('cart/coupon')
  async removeCoupon(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    await this.shop.setCoupon(cart.id, null);
    return this.shop.cartView({ ...cart, couponCode: null });
  }

  // -------------------------------------------------------------------- checkout
  @Get('checkout/options')
  @Header('cache-control', 'no-store')
  async options(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    return { ...(await this.shop.checkoutOptions(cart)), provider: this.payments.provider };
  }

  @Get('checkout/summary')
  @Header('cache-control', 'no-store')
  async summary(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query({
      schema: z
        .object({ shipping: z.string().max(40).optional(), cod: z.enum(['1', '0']).optional() })
        .strict(),
    })
    q: { shipping?: string; cod?: '1' | '0' },
  ) {
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    return this.shop.cartView(cart, { shippingMethodId: q.shipping, cod: q.cod === '1' });
  }

  @Post('checkout')
  @RateLimit('checkout', 10)
  async checkout(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({
      schema: checkoutInputSchema.and(
        z.object({ turnstileToken: z.string().max(2048).optional() }),
      ),
    })
    body: z.infer<typeof checkoutInputSchema> & { turnstileToken?: string },
  ) {
    if (!(await verifyTurnstile(this.env, body.turnstileToken, clientIp(req))))
      throw ProblemException.forbidden('Bot check failed').withCode('bot_check_failed');
    const key = this.idempotency.keyFrom(req);
    const cart = await this.cart(req, reply, true);
    if (!cart) throw new Error('cart');
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    const { turnstileToken: _t, ...input } = body;
    const result = await this.idempotency.run(
      'checkout',
      key,
      { cart: cart.id, input },
      async () => {
        const placed = await this.shop.checkout(cart, input, customer?.id ?? null);
        // Stripe: hosted Checkout Session URL; simulator: signed local page.
        const payment = placed.payment
          ? {
              id: placed.payment.id,
              url: await this.payments.start(placed.payment.id, placed.lookupToken),
            }
          : null;
        return { status: 201, body: { ...placed, payment } };
      },
    );
    void reply.status(result.status);
    return result.body;
  }

  // --------------------------------------------------------------- payments (sim)
  @Get('payments/simulator/:id')
  @Header('cache-control', 'no-store')
  async simulator(
    @Param('id', { schema: id }) paymentId: string,
    @Query({ schema: signedQuery }) q: { s: string },
  ) {
    return this.shop.paymentForSimulator(paymentId, q.s);
  }

  /** Local stand-in for the signed Stripe webhook (idempotent). */
  @Post('payments/simulator/:id/complete')
  @HttpCode(200)
  @RateLimit('payment', 30)
  async complete(
    @Param('id', { schema: id }) paymentId: string,
    @Body({
      schema: z.object({ s: z.string().max(64), outcome: z.enum(['success', 'failure']) }).strict(),
    })
    body: { s: string; outcome: 'success' | 'failure' },
  ) {
    return this.shop.completePayment(paymentId, body.s, body.outcome);
  }

  // ---------------------------------------------------------------------- orders
  private async order(
    req: FastifyRequest,
    number: string,
    q: { t?: string | undefined; email?: string | undefined },
  ) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    return this.shop.findOrder(number, { token: q.t, email: q.email, customerId: customer?.id });
  }

  @Post('orders/lookup')
  @HttpCode(200)
  @RateLimit('lookup', 10)
  async lookup(
    @Req() req: FastifyRequest,
    @Body({ schema: orderLookupSchema }) body: z.infer<typeof orderLookupSchema>,
  ) {
    const order = await this.order(req, body.number, { email: body.email });
    return this.shop.orderView(order);
  }

  @Get('orders/:number')
  @Header('cache-control', 'no-store')
  @RateLimit('lookup', 60)
  async getOrder(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ) {
    return this.shop.orderView(await this.order(req, number, q));
  }

  @Post('orders/:number/pay')
  @HttpCode(200)
  @RateLimit('payment', 10)
  async pay(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ) {
    const order = await this.order(req, number, q);
    const retry = await this.shop.retryPayment(order.id);
    return { id: retry.id, url: await this.payments.start(retry.id, q.t ?? null) };
  }

  @Post('orders/:number/cancel')
  @HttpCode(204)
  @RateLimit('orders', 10)
  async cancel(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ): Promise<void> {
    await this.shop.cancelByCustomer(await this.order(req, number, q));
  }

  @Post('orders/:number/withdrawals')
  @RateLimit('orders', 10)
  async withdraw(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
    @Body({ schema: withdrawalInputSchema }) body: z.infer<typeof withdrawalInputSchema>,
  ) {
    const key = this.idempotency.keyFrom(req);
    const order = await this.order(req, number, q);
    const result = await this.idempotency.run('withdrawal', key, { number, body }, async () => ({
      status: 201,
      body: await this.shop.withdraw(order, body),
    }));
    return result.body;
  }

  @Get('orders/:number/claim-code/:lineId')
  @Header('cache-control', 'no-store')
  async claimCode(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Param('lineId', { schema: id }) lineId: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ) {
    const order = await this.order(req, number, q);
    return { code: this.shop.claimCode(order.id, lineId) };
  }

  @Post('orders/:number/claims')
  @RateLimit('claims', 5)
  async claim(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
    @Body({ schema: claimInputSchema }) body: z.infer<typeof claimInputSchema>,
  ) {
    const key = this.idempotency.keyFrom(req);
    const order = await this.order(req, number, q);
    const result = await this.idempotency.run('claim', key, { number, body }, async () => ({
      status: 201,
      body: await this.shop.submitClaim(order, body),
    }));
    return result.body;
  }

  /**
   * Claim photos (MASTER_PROMPT evidence rules): EXIF presence is recorded as a fraud signal
   * before re-encoding strips metadata; stored in the private area, never publicly served.
   */
  @Post('orders/:number/claims/:claimId/photos')
  @RateLimit('claims', 20)
  async claimPhoto(
    @Req() req: FastifyRequest,
    @Param('number', { schema: orderNumber }) number: string,
    @Param('claimId', { schema: id }) claimId: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ) {
    const order = await this.order(req, number, q);
    const [claim] = await this.handle.db
      .select()
      .from(claims)
      .where(and(eq(claims.id, claimId), eq(claims.orderId, order.id)))
      .limit(1);
    if (!claim) throw ProblemException.notFound('Claim not found').withCode('claim_not_found');
    if (claim.photos.length >= 6)
      throw ProblemException.unprocessable('Maximum 6 photos per claim').withCode(
        'claim_photo_limit',
      );
    if (!req.isMultipart())
      throw ProblemException.unprocessable('Expected multipart/form-data').withCode('invalid_file');
    const file = await req.file();
    if (!file) throw ProblemException.unprocessable('Missing file').withCode('invalid_file');
    const data = await file.toBuffer();
    let meta: Metadata;
    try {
      meta = await sharp(data, { limitInputPixels: 60_000_000 }).metadata();
    } catch {
      throw ProblemException.unprocessable('Not an image').withCode('invalid_image');
    }
    if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format))
      throw ProblemException.unprocessable('Unsupported image').withCode('invalid_image');
    const out = await sharp(data)
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    const key = `private/claims/${claim.id}/${randomUUID()}.webp`;
    await this.storage.put(key, out);
    const risk = meta.exif ? 0 : 10;
    await this.handle.db
      .update(claims)
      .set({
        photos: sql`${claims.photos} || ${JSON.stringify([key])}::jsonb`,
        riskScore: sql`least(100, ${claims.riskScore} + ${risk})`,
      })
      .where(eq(claims.id, claim.id));
    return { ok: true, photos: claim.photos.length + 1 };
  }

  @Get('orders/:number/invoice')
  async invoice(
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
    @Param('number', { schema: orderNumber }) number: string,
    @Query({ schema: tokenQuery }) q: z.infer<typeof tokenQuery>,
  ): Promise<void> {
    const order = await this.order(req, number, q);
    const [inv] = await this.handle.db
      .select()
      .from(invoices)
      .where(eq(invoices.orderId, order.id))
      .limit(1);
    if (!inv)
      throw ProblemException.notFound('The invoice is issued after payment').withCode(
        'invoice_not_ready',
      );
    const lines = await this.handle.db
      .select()
      .from(orderLines)
      .where(eq(orderLines.orderId, order.id));
    const address = order.shippingAddress as {
      name: string;
      line1: string;
      city: string;
      postalCode: string;
      countryCode: string;
    };
    const billing = order.billing as { company?: string; nip?: string } | null;
    const html = renderInvoiceHtml({
      number: inv.number,
      issuedAt: inv.issuedAt,
      orderNumber: order.number,
      currency: order.currency as Currency,
      taxRegime: order.taxRegime,
      seller: {
        name: '[XXXXX] COMPANY_LEGAL_NAME',
        nip: '[XXXXX]',
        address: '[XXXXX] SELLER_ADDRESS',
      },
      buyer: {
        name: address.name,
        address: `${address.line1}, ${address.postalCode} ${address.city}, ${address.countryCode}`,
        company: billing?.company,
        nip: billing?.nip,
      },
      lines: lines
        .filter((l) => l.status !== 'cancelled')
        .map((l) => ({
          name: `${l.name} ${l.scaleMm} mm (${l.sku})`,
          quantity: l.quantity,
          totalMinor: l.totalMinor,
          vatRateBp: l.vatRateBp,
          vatMinor: l.vatMinor,
        })),
      shippingMinor: order.shippingMinor,
      codFeeMinor: order.codFeeMinor,
      totalMinor: order.totalMinor,
      vatMinor: order.vatMinor,
    });
    await reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'private, no-store')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'")
      .send(html);
  }

  // --------------------------------------------------------------------- account
  @Post('auth/magic-link')
  @HttpCode(204)
  @RateLimit('auth', 5)
  async magicLink(
    @Req() req: FastifyRequest,
    @Body({
      schema: magicLinkRequestSchema.and(
        z.object({ turnstileToken: z.string().max(2048).optional() }),
      ),
    })
    body: z.infer<typeof magicLinkRequestSchema> & { turnstileToken?: string },
  ): Promise<void> {
    if (!(await verifyTurnstile(this.env, body.turnstileToken, clientIp(req))))
      throw ProblemException.forbidden('Bot check failed').withCode('bot_check_failed');
    // Same response whether the email exists or not (no account enumeration).
    await this.auth.requestLink(body.email, body.locale);
  }

  @Post('auth/magic-link/verify')
  @HttpCode(200)
  @RateLimit('auth', 20)
  async verify(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({ schema: magicLinkVerifySchema }) body: z.infer<typeof magicLinkVerifySchema>,
  ) {
    const ua = req.headers['user-agent'];
    const { sessionToken, maxAgeSeconds } = await this.auth.verifyLink(body.token, {
      userAgent: typeof ua === 'string' ? ua : undefined,
      ip: clientIp(req),
    });
    setCookie(this.env, reply, 'sid', sessionToken, maxAgeSeconds);
    return { ok: true };
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.revoke(readCookie(this.env, req, 'sid'));
    clearCookie(this.env, reply, 'sid');
  }

  @Get('account')
  @Header('cache-control', 'no-store')
  async account(@Req() req: FastifyRequest) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    if (!customer) return { customer: null };
    const [orderRows, sessionRows] = await Promise.all([
      this.auth.accountOrders(customer.id),
      this.auth.sessionsOf(customer.id),
    ]);
    return { customer, orders: orderRows, sessions: sessionRows };
  }

  @Delete('account/sessions/:id')
  @HttpCode(204)
  async revokeSession(
    @Req() req: FastifyRequest,
    @Param('id', { schema: id }) sessionId: string,
  ): Promise<void> {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    if (!customer) throw ProblemException.notFound('Not signed in').withCode('sign_in_required');
    await this.auth.revokeSession(customer.id, sessionId);
  }

  // --------------------------------------------------------------------- support
  @Post('support/tickets')
  @RateLimit('support', 5)
  async ticket(
    @Req() req: FastifyRequest,
    @Body({
      schema: ticketInputSchema.and(z.object({ turnstileToken: z.string().max(2048).optional() })),
    })
    body: z.infer<typeof ticketInputSchema> & { turnstileToken?: string },
  ) {
    if (!(await verifyTurnstile(this.env, body.turnstileToken, clientIp(req))))
      throw ProblemException.forbidden('Bot check failed').withCode('bot_check_failed');
    const { turnstileToken: _t, ...input } = body;
    return this.support.create(input);
  }
}
