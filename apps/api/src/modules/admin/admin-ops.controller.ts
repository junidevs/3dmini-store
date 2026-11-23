import {
  claimDecisionSchema,
  couponAdminSchema,
  lineTransitionSchema,
  refundInputSchema,
  shipmentInputSchema,
  ticketReplySchema,
  variantCostSchema,
} from '@3dmini/contracts';
import {
  Body,
  Controller,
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
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { STORAGE_KEY_PATTERN, StorageService } from '../storage/storage.service.js';
import { AdminOpsService } from './admin-ops.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const id = z.uuid();
const listQuery = z
  .object({
    status: z.string().max(40).optional(),
    q: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

function csv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const head = Object.keys(rows[0] ?? {});
  const cell = (v: unknown) => {
    const s =
      v instanceof Date
        ? v.toISOString()
        : typeof v === 'object' && v !== null
          ? JSON.stringify(v)
          : typeof v === 'string'
            ? v
            : typeof v === 'number' || typeof v === 'boolean'
              ? String(v)
              : '';
    // Neutralise spreadsheet formula injection.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [head.join(','), ...rows.map((r) => head.map((h) => cell(r[h])).join(','))].join('\n');
}

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminOpsController {
  constructor(
    @Inject(AdminOpsService) private readonly ops: AdminOpsService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  // orders
  @Get('orders')
  @Roles(['ops', 'support', 'production'])
  @Header('cache-control', 'no-store')
  orders(@Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {
    return this.ops.listOrders(q);
  }

  @Get('orders/:id')
  @Roles(['ops', 'support', 'production'])
  @Header('cache-control', 'no-store')
  order(@Param('id', { schema: id }) orderId: string) {
    return this.ops.orderDetail(orderId);
  }

  @Post('order-lines/:id/transition')
  @Roles(['ops', 'production'])
  @HttpCode(204)
  async transition(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) lineId: string,
    @Body({ schema: lineTransitionSchema }) body: z.infer<typeof lineTransitionSchema>,
  ): Promise<void> {
    await this.ops.transitionLine(lineId, body.to, body.note, staffOf(req).email);
  }

  @Post('orders/:id/cancel')
  @Roles(['ops'])
  @HttpCode(204)
  async cancel(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) orderId: string,
  ): Promise<void> {
    await this.ops.cancelOrder(orderId, staffOf(req).email);
  }

  @Post('orders/:id/shipments')
  @Roles(['ops', 'production'])
  shipment(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) orderId: string,
    @Body({ schema: shipmentInputSchema }) body: z.infer<typeof shipmentInputSchema>,
  ) {
    return this.ops.createShipment(orderId, body, staffOf(req).email);
  }

  @Post('shipments/:id/ship')
  @Roles(['ops', 'production'])
  @HttpCode(204)
  async ship(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) shipmentId: string,
  ): Promise<void> {
    await this.ops.shipShipment(shipmentId, staffOf(req).email);
  }

  @Post('shipments/:id/deliver')
  @Roles(['ops'])
  @HttpCode(204)
  async deliver(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) shipmentId: string,
  ): Promise<void> {
    await this.ops.deliverShipment(shipmentId, staffOf(req).email);
  }

  /** Refunds: owner only (step-up re-authentication arrives with staff passkeys, ADR-0007). */
  @Post('orders/:id/refunds')
  @Roles([])
  refund(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) orderId: string,
    @Body({ schema: refundInputSchema }) body: z.infer<typeof refundInputSchema>,
  ) {
    return this.ops.refund(orderId, body.amountMinor, body.reason, staffOf(req).email);
  }

  @Get('production')
  @Roles(['ops', 'production'])
  @Header('cache-control', 'no-store')
  production() {
    return this.ops.productionQueue();
  }

  // returns
  @Get('withdrawals')
  @Roles(['ops', 'support'])
  @Header('cache-control', 'no-store')
  withdrawals() {
    return this.ops.listWithdrawals();
  }

  @Post('withdrawals/:id/received')
  @Roles(['ops'])
  @HttpCode(204)
  async received(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) withdrawalId: string,
  ): Promise<void> {
    await this.ops.receiveWithdrawal(withdrawalId, staffOf(req).email);
  }

  @Get('claims')
  @Roles(['ops', 'support'])
  @Header('cache-control', 'no-store')
  claims() {
    return this.ops.listClaims();
  }

  @Post('claims/:id/decision')
  @Roles(['ops', 'support'])
  @HttpCode(204)
  async decide(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) claimId: string,
    @Body({ schema: claimDecisionSchema }) body: z.infer<typeof claimDecisionSchema>,
  ): Promise<void> {
    await this.ops.decideClaim(claimId, body.decision, body.resolution, staffOf(req).email);
  }

  /** Private evidence files (claim photos) - staff only, never on the public media route. */
  @Get('files/*')
  @Roles(['ops', 'support'])
  async file(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const key = (req.params as Record<string, string | undefined>)['*'] ?? '';
    if (!key.startsWith('private/') || !STORAGE_KEY_PATTERN.test(key)) {
      await reply.status(404).send();
      return;
    }
    const f = await this.storage.open(key);
    if (!f) {
      await reply.status(404).send();
      return;
    }
    await reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(f.stream);
  }

  // support
  @Get('tickets')
  @Roles(['support', 'ops'])
  @Header('cache-control', 'no-store')
  tickets(
    @Query({
      schema: z.object({ status: z.enum(['open', 'pending', 'closed']).optional() }).strict(),
    })
    q: {
      status?: string;
    },
  ) {
    return this.ops.listTickets(q.status);
  }

  @Get('tickets/:id')
  @Roles(['support', 'ops'])
  @Header('cache-control', 'no-store')
  ticket(@Param('id', { schema: id }) ticketId: string) {
    return this.ops.ticket(ticketId);
  }

  @Post('tickets/:id/replies')
  @Roles(['support', 'ops'])
  @HttpCode(204)
  async reply(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) ticketId: string,
    @Body({ schema: ticketReplySchema }) body: z.infer<typeof ticketReplySchema>,
  ): Promise<void> {
    await this.ops.replyTicket(ticketId, body.body, body.status, staffOf(req).email);
  }

  // customers & marketing
  @Get('customers')
  @Roles(['support', 'ops'])
  @Header('cache-control', 'no-store')
  async customers(
    @Query({ schema: z.object({ q: z.string().max(100).optional() }).strict() }) q: { q?: string },
  ) {
    return { items: await this.ops.listCustomers(q.q), accounts: await this.ops.accountsCount() };
  }

  @Get('coupons')
  @Roles(['ops'])
  @Header('cache-control', 'no-store')
  coupons() {
    return this.ops.listCoupons();
  }

  @Put('coupons')
  @Roles([])
  @HttpCode(204)
  async saveCoupon(
    @Req() req: AdminRequest,
    @Body({ schema: couponAdminSchema }) body: z.infer<typeof couponAdminSchema>,
  ): Promise<void> {
    await this.ops.upsertCoupon(body, staffOf(req).email);
  }

  // finance
  @Get('costs')
  @Roles([])
  @Header('cache-control', 'no-store')
  costs() {
    return this.ops.costs();
  }

  @Put('variants/:id/cost')
  @Roles(['production'])
  @HttpCode(204)
  async setCost(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) variantId: string,
    @Body({ schema: variantCostSchema }) body: z.infer<typeof variantCostSchema>,
  ): Promise<void> {
    await this.ops.setCost(variantId, body, staffOf(req).email);
  }

  @Get('finance/:month')
  @Roles([])
  @Header('cache-control', 'no-store')
  finance(@Param('month', { schema: month }) m: string) {
    return this.ops.financeReport(m);
  }

  @Get('finance/:month/:file')
  @Roles([])
  async financeCsv(
    @Param('month', { schema: month }) m: string,
    @Param('file', { schema: z.enum(['orders.csv', 'refunds.csv', 'vat.csv', 'packaging.csv']) })
    file: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const r = await this.ops.financeReport(m);
    const rows: Record<string, unknown>[] =
      file === 'orders.csv'
        ? r.orders
        : file === 'refunds.csv'
          ? r.refunds
          : file === 'vat.csv'
            ? r.byRate
            : Object.entries(r.packagingByCountry).flatMap(([country, mats]) =>
                Object.entries(mats).map(([material, grams]) => ({ country, material, grams })),
              );
    await reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="${m}-${file}"`)
      .send(String.fromCharCode(0xfeff) + csv(rows));
  }
}
