import {
  accountDeleteSchema,
  profileInputSchema,
  savedAddressSchema,
  stockAlertInputSchema,
} from '@3dmini/contracts';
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
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { FastifyReply, FastifyRequest } from 'fastify';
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
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { AuthService } from '../identity/auth.service.js';
import { PasskeysService } from '../identity/passkeys.service.js';
import { MarketsService } from '../markets/markets.service.js';
import { ShopService } from '../shop/shop.service.js';
import { AccountService } from './account.service.js';

const id = z.uuid();
const localeQuery = z.object({ locale: z.enum(['pl', 'en']).default('pl') }).strict();
// WebAuthn JSON is verified cryptographically by @simplewebauthn; here only shape + size.
const webauthnJson = z.object({ id: z.string().max(1400), type: z.literal('public-key') }).loose();
const passkeyRegisterSchema = z
  .object({ challengeId: z.uuid(), response: webauthnJson, name: z.string().max(60).default('') })
  .strict();
const passkeyLoginSchema = z.object({ challengeId: z.uuid(), response: webauthnJson }).strict();

/** Customer account extras (wishlist, addresses, GDPR, passkeys) and stock alerts (S4/S5). */
@Controller()
@UseGuards(RateLimitGuard)
export class AccountController {
  constructor(
    @Inject(AccountService) private readonly account: AccountService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(PasskeysService) private readonly passkeys: PasskeysService,
    @Inject(ShopService) private readonly shop: ShopService,
    @Inject(MarketsService) private readonly markets: MarketsService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private async me(req: FastifyRequest) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    if (!customer)
      throw ProblemException.unauthorized('Sign in first').withCode('sign_in_required');
    return customer;
  }

  // ------------------------------------------------------------------ wishlist
  @Get('account/wishlist')
  @Header('cache-control', 'no-store')
  async wishlist(
    @Req() req: FastifyRequest,
    @Query({ schema: localeQuery }) q: { locale: 'pl' | 'en' },
  ) {
    const me = await this.me(req);
    return this.account.wishlist(me.id, q.locale);
  }

  /** Product ids only (heart state on product cards); empty for guests. */
  @Get('account/wishlist/ids')
  @Header('cache-control', 'no-store')
  async wishlistIds(@Req() req: FastifyRequest) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    return {
      signedIn: customer !== null,
      ids: customer ? await this.account.wishlistIds(customer.id) : [],
    };
  }

  @Put('account/wishlist/:productId')
  @HttpCode(204)
  @RateLimit('account', 60)
  async addWish(@Req() req: FastifyRequest, @Param('productId', { schema: id }) productId: string) {
    await this.account.addWish((await this.me(req)).id, productId);
  }

  @Delete('account/wishlist/:productId')
  @HttpCode(204)
  async removeWish(
    @Req() req: FastifyRequest,
    @Param('productId', { schema: id }) productId: string,
  ) {
    await this.account.removeWish((await this.me(req)).id, productId);
  }

  // ----------------------------------------------------------------- addresses
  @Get('account/addresses')
  @Header('cache-control', 'no-store')
  async addresses(@Req() req: FastifyRequest) {
    return this.account.addresses((await this.me(req)).id);
  }

  @Post('account/addresses')
  @RateLimit('account', 30)
  async addAddress(
    @Req() req: FastifyRequest,
    @Body({ schema: savedAddressSchema }) body: z.infer<typeof savedAddressSchema>,
  ) {
    return this.account.saveAddress((await this.me(req)).id, null, body);
  }

  @Put('account/addresses/:id')
  @RateLimit('account', 30)
  async updateAddress(
    @Req() req: FastifyRequest,
    @Param('id', { schema: id }) addressId: string,
    @Body({ schema: savedAddressSchema }) body: z.infer<typeof savedAddressSchema>,
  ) {
    return this.account.saveAddress((await this.me(req)).id, addressId, body);
  }

  @Delete('account/addresses/:id')
  @HttpCode(204)
  async deleteAddress(@Req() req: FastifyRequest, @Param('id', { schema: id }) addressId: string) {
    await this.account.deleteAddress((await this.me(req)).id, addressId);
  }

  // ------------------------------------------------------------- profile/GDPR
  @Put('account/profile')
  @HttpCode(204)
  @RateLimit('account', 20)
  async profile(
    @Req() req: FastifyRequest,
    @Body({ schema: profileInputSchema }) body: z.infer<typeof profileInputSchema>,
  ) {
    await this.account.setProfile((await this.me(req)).id, body);
  }

  @Get('account/export')
  @RateLimit('export', 3)
  async exportData(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const data = await this.account.exportData((await this.me(req)).id);
    await reply
      .header('content-type', 'application/json; charset=utf-8')
      .header('content-disposition', 'attachment; filename="moje-dane.json"')
      .header('cache-control', 'private, no-store')
      .send(JSON.stringify(data, null, 2));
  }

  @Post('account/delete')
  @HttpCode(204)
  @RateLimit('account', 3)
  async deleteAccount(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({ schema: accountDeleteSchema }) _body: z.infer<typeof accountDeleteSchema>,
  ): Promise<void> {
    await this.account.deleteAccount((await this.me(req)).id);
    clearCookie(this.env, reply, 'sid');
  }

  // ------------------------------------------------------------------ passkeys
  @Get('account/passkeys')
  @Header('cache-control', 'no-store')
  async passkeyList(@Req() req: FastifyRequest) {
    return this.passkeys.list((await this.me(req)).id);
  }

  @Post('account/passkeys/options')
  @HttpCode(200)
  @RateLimit('auth', 10)
  async passkeyRegisterOptions(@Req() req: FastifyRequest) {
    return this.passkeys.registrationOptions(await this.me(req));
  }

  @Post('account/passkeys')
  @HttpCode(204)
  @RateLimit('auth', 10)
  async passkeyRegister(
    @Req() req: FastifyRequest,
    @Body({ schema: passkeyRegisterSchema }) body: z.infer<typeof passkeyRegisterSchema>,
  ): Promise<void> {
    const me = await this.me(req);
    await this.passkeys.register(
      me.id,
      body.challengeId,
      body.response as unknown as RegistrationResponseJSON,
      body.name,
    );
  }

  @Delete('account/passkeys/:id')
  @HttpCode(204)
  async passkeyRemove(
    @Req() req: FastifyRequest,
    @Param('id', { schema: z.string().max(1400) }) credentialId: string,
  ) {
    await this.passkeys.remove((await this.me(req)).id, credentialId);
  }

  @Post('auth/passkey/options')
  @HttpCode(200)
  @RateLimit('auth', 20)
  async passkeyLoginOptions() {
    return this.passkeys.loginOptions();
  }

  @Post('auth/passkey')
  @HttpCode(200)
  @RateLimit('auth', 20)
  async passkeyLogin(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body({ schema: passkeyLoginSchema }) body: z.infer<typeof passkeyLoginSchema>,
  ) {
    const ua = req.headers['user-agent'];
    const { sessionToken, maxAgeSeconds } = await this.passkeys.login(
      body.challengeId,
      body.response as unknown as AuthenticationResponseJSON,
      { userAgent: typeof ua === 'string' ? ua : undefined, ip: clientIp(req) },
    );
    setCookie(this.env, reply, 'sid', sessionToken, maxAgeSeconds);
    return { ok: true };
  }

  // -------------------------------------------------------------- stock alerts
  @Post('stock-alerts')
  @RateLimit('alerts', 10)
  async stockAlert(
    @Req() req: FastifyRequest,
    @Body({
      schema: stockAlertInputSchema.and(
        z.object({ turnstileToken: z.string().max(2048).optional() }),
      ),
    })
    body: z.infer<typeof stockAlertInputSchema> & { turnstileToken?: string },
  ) {
    if (!(await verifyTurnstile(this.env, body.turnstileToken, clientIp(req))))
      throw ProblemException.forbidden('Bot check failed').withCode('bot_check_failed');
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    return this.account.subscribeStock({ ...body, customerId: customer?.id ?? null });
  }

  // ------------------------------------------------------------------- reorder
  @Post('orders/:number/reorder')
  @HttpCode(200)
  @RateLimit('cart', 20)
  async reorder(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Param('number', { schema: z.string().regex(/^3DM-\d{4}-\d{1,9}$/) }) number: string,
    @Query({ schema: z.object({ t: z.string().max(64).optional() }).strict() }) q: { t?: string },
  ) {
    const customer = await this.auth.customerFromSession(readCookie(this.env, req, 'sid'));
    const order = await this.shop.findOrder(number, { token: q.t, customerId: customer?.id });
    const market = await this.markets.forRequest(req);
    const token = readCookie(this.env, req, 'cart');
    const { cart, token: raw } = await this.shop.ensureCart(token, {
      countryCode: market.countryCode,
      currency: market.currency,
    });
    if (raw && raw !== token) setCookie(this.env, reply, 'cart', raw, 60 * 60 * 24 * 30);
    return this.account.reorder(order.id, cart.id);
  }
}
