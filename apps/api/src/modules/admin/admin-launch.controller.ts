import { randomUUID } from 'node:crypto';
import {
  cannedReplySchema,
  costEntrySchema,
  eprRegistrationSchema,
  packOutSchema,
  packagingItemSchema,
  payoutImportSchema,
  printJobInputSchema,
  printJobMoveSchema,
  printerInputSchema,
  resinInputSchema,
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
import type { FastifyReply } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import { ProblemException } from '../../common/problem.js';
import { StorageService } from '../storage/storage.service.js';
import { AdminLaunchService } from './admin-launch.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const id = z.uuid();
const optionalId = z.union([z.uuid(), z.literal('new')]);
const asId = (v: string): string | null => (v === 'new' ? null : v);

function csvBody(body: unknown): string {
  const parsed = z.string().min(10).max(2_000_000).safeParse(body);
  if (!parsed.success)
    throw ProblemException.unprocessable('Send the file as text/csv (10 B - 2 MB)');
  return parsed.data;
}

/** Launch-completion back office endpoints (ADR-0026). Every mutation is audited. */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminLaunchController {
  constructor(
    @Inject(AdminLaunchService) private readonly svc: AdminLaunchService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  // tasks
  @Get('tasks')
  @Roles(['ops', 'support', 'production'])
  @Header('cache-control', 'no-store')
  tasks(
    @Query({ schema: z.object({ status: z.enum(['open', 'done']).default('open') }).strict() })
    q: {
      status: 'open' | 'done';
    },
  ) {
    return this.svc.tasks(q.status);
  }

  @Get('attention')
  @Roles(['ops', 'support', 'production', 'content'])
  @Header('cache-control', 'no-store')
  attention() {
    return this.svc.attention();
  }

  @Get('trends')
  @Roles(['ops', 'content', 'production'])
  @Header('cache-control', 'no-store')
  trends(
    @Query({ schema: z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }) })
    q: {
      days: number;
    },
  ) {
    return this.svc.trends(q.days);
  }

  @Get('low-resins')
  @Roles(['ops', 'production'])
  @Header('cache-control', 'no-store')
  lowResins() {
    return this.svc.lowResins();
  }

  @Post('tasks/:id/resolve')
  @Roles(['ops', 'support', 'production'])
  @HttpCode(204)
  async resolve(@Req() req: AdminRequest, @Param('id', { schema: id }) taskId: string) {
    await this.svc.resolveTask(taskId, staffOf(req).email);
  }

  // canned replies
  @Get('canned-replies')
  @Roles(['support', 'ops'])
  cannedReplies() {
    return this.svc.cannedReplies();
  }

  @Put('canned-replies/:id')
  @Roles(['support', 'ops'])
  @HttpCode(204)
  async saveCanned(
    @Req() req: AdminRequest,
    @Param('id', { schema: optionalId }) replyId: string,
    @Body({ schema: cannedReplySchema }) body: z.infer<typeof cannedReplySchema>,
  ) {
    await this.svc.saveCannedReply(asId(replyId), body, staffOf(req).email);
  }

  @Delete('canned-replies/:id')
  @Roles(['support', 'ops'])
  @HttpCode(204)
  async deleteCanned(@Req() req: AdminRequest, @Param('id', { schema: id }) replyId: string) {
    await this.svc.deleteCannedReply(replyId, staffOf(req).email);
  }

  // production catalogs
  @Get('printers')
  @Roles(['production', 'ops', 'content'])
  printers() {
    return this.svc.printers();
  }

  @Put('printers/:id')
  @Roles(['production'])
  @HttpCode(204)
  async savePrinter(
    @Req() req: AdminRequest,
    @Param('id', { schema: optionalId }) printerId: string,
    @Body({ schema: printerInputSchema }) body: z.infer<typeof printerInputSchema>,
  ) {
    await this.svc.savePrinter(asId(printerId), body, staffOf(req).email);
  }

  @Get('resins')
  @Roles(['production', 'ops', 'content'])
  resins() {
    return this.svc.resins();
  }

  @Put('resins/:id')
  @Roles(['production'])
  @HttpCode(204)
  async saveResin(
    @Req() req: AdminRequest,
    @Param('id', { schema: optionalId }) resinId: string,
    @Body({ schema: resinInputSchema }) body: z.infer<typeof resinInputSchema>,
  ) {
    await this.svc.saveResin(asId(resinId), body, staffOf(req).email);
  }

  @Get('print-jobs')
  @Roles(['production', 'ops'])
  @Header('cache-control', 'no-store')
  printQueue() {
    return this.svc.printQueue();
  }

  @Post('print-jobs')
  @Roles(['production'])
  createJob(
    @Req() req: AdminRequest,
    @Body({ schema: printJobInputSchema }) body: z.infer<typeof printJobInputSchema>,
  ) {
    return this.svc.createPrintJob(body, staffOf(req).email);
  }

  @Post('print-jobs/:id/move')
  @Roles(['production'])
  @HttpCode(204)
  async moveJob(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) jobId: string,
    @Body({ schema: printJobMoveSchema }) body: z.infer<typeof printJobMoveSchema>,
  ) {
    await this.svc.movePrintJob(jobId, body.to, body.failureReason, staffOf(req).email);
  }

  // packaging + EPR
  @Get('packaging')
  @Roles(['ops', 'production'])
  packaging() {
    return this.svc.packaging();
  }

  @Put('packaging/:id')
  @Roles(['ops'])
  @HttpCode(204)
  async savePackaging(
    @Req() req: AdminRequest,
    @Param('id', { schema: optionalId }) itemId: string,
    @Body({ schema: packagingItemSchema }) body: z.infer<typeof packagingItemSchema>,
  ) {
    await this.svc.savePackaging(asId(itemId), body, staffOf(req).email);
  }

  @Get('epr')
  @Roles(['ops'])
  @Header('cache-control', 'no-store')
  epr() {
    return this.svc.epr();
  }

  @Put('epr')
  @Roles(['owner'])
  @HttpCode(204)
  async saveEpr(
    @Req() req: AdminRequest,
    @Body({ schema: eprRegistrationSchema }) body: z.infer<typeof eprRegistrationSchema>,
  ) {
    await this.svc.saveEpr(body, staffOf(req).email);
  }

  @Delete('epr/:country')
  @Roles(['owner'])
  @HttpCode(204)
  async deleteEpr(
    @Req() req: AdminRequest,
    @Param('country', { schema: z.string().regex(/^[A-Z]{2}$/) }) country: string,
  ) {
    await this.svc.deleteEpr(country, staffOf(req).email);
  }

  @Post('orders/:id/pack-out')
  @Roles(['ops', 'production'])
  packOut(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) orderId: string,
    @Body({ schema: packOutSchema }) body: z.infer<typeof packOutSchema>,
  ) {
    return this.svc.packOut(orderId, body, staffOf(req).email);
  }

  /** Pack-out photo (claims evidence): re-encoded, private storage, max 6 per parcel. */
  @Post('shipments/:id/photos')
  @Roles(['ops', 'production'])
  async packoutPhoto(@Req() req: AdminRequest, @Param('id', { schema: id }) shipmentId: string) {
    if (!req.isMultipart()) throw ProblemException.unprocessable('Expected multipart/form-data');
    const file = await req.file();
    if (!file) throw ProblemException.unprocessable('Missing file');
    const data = await file.toBuffer();
    let out: Buffer;
    try {
      out = await sharp(data, { limitInputPixels: 60_000_000 })
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw ProblemException.unprocessable('Not an image');
    }
    const key = `private/packout/${shipmentId}/${randomUUID()}.webp`;
    await this.storage.put(key, out);
    return { photos: await this.svc.addPackoutPhoto(shipmentId, key) };
  }

  // reconciliation
  @Get('payouts')
  @Roles(['owner'])
  @Header('cache-control', 'no-store')
  payouts() {
    return this.svc.payoutsList();
  }

  @Get('payouts/:id')
  @Roles(['owner'])
  payoutItems(@Param('id', { schema: id }) payoutId: string) {
    return this.svc.payoutItems(payoutId);
  }

  /** Body: text/csv (order_number,type,gross,fee); payout metadata in the query string. */
  @Post('payouts')
  @Roles(['owner'])
  importPayout(
    @Req() req: AdminRequest,
    @Query({
      schema: payoutImportSchema
        .omit({ csv: true })
        .extend({ feeMinor: z.coerce.number().int().min(0).max(100_000_000).default(0) }),
    })
    q: Omit<z.infer<typeof payoutImportSchema>, 'csv'>,
    @Body() body: unknown,
  ) {
    return this.svc.importPayout({ ...q, csv: csvBody(body) }, staffOf(req).email);
  }

  // cost dashboard + valuation
  @Get('cost-dashboard')
  @Roles(['owner'])
  @Header('cache-control', 'no-store')
  costDashboard() {
    return this.svc.costDashboard();
  }

  @Put('cost-entries')
  @Roles(['owner'])
  @HttpCode(204)
  async saveCost(
    @Req() req: AdminRequest,
    @Body({ schema: costEntrySchema }) body: z.infer<typeof costEntrySchema>,
  ) {
    await this.svc.saveCost(body, staffOf(req).email);
  }

  @Delete('cost-entries/:month/:service')
  @Roles(['owner'])
  @HttpCode(204)
  async deleteCost(
    @Req() req: AdminRequest,
    @Param('month', { schema: z.string().regex(/^\d{4}-\d{2}$/) }) month: string,
    @Param('service', { schema: z.string().min(2).max(60) }) service: string,
  ) {
    await this.svc.deleteCost(month, service, staffOf(req).email);
  }

  @Get('stock-valuation')
  @Roles(['owner'])
  @Header('cache-control', 'no-store')
  valuation() {
    return this.svc.stockValuation();
  }

  // schedules, waitlists
  @Get('schedules')
  @Roles(['ops', 'content'])
  @Header('cache-control', 'no-store')
  schedules() {
    return this.svc.schedules();
  }

  @Get('stock-alerts')
  @Roles(['ops', 'content'])
  @Header('cache-control', 'no-store')
  stockAlerts() {
    return this.svc.stockAlertsSummary();
  }

  @Post('stock-alerts/:productId/release')
  @Roles(['ops'])
  @HttpCode(204)
  async release(@Req() req: AdminRequest, @Param('productId', { schema: id }) productId: string) {
    await this.svc.releaseWaitlist(productId, staffOf(req).email);
  }

  // CSV
  @Get('products.csv')
  @Roles(['content', 'ops'])
  async exportCsv(@Res() reply: FastifyReply): Promise<void> {
    const csv = await this.svc.exportProductsCsv();
    await reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="produkty.csv"')
      .header('cache-control', 'no-store')
      .send(String.fromCharCode(0xfeff) + csv);
  }

  /** Body: text/csv with PRODUCT_CSV_HEADER columns; ?dryRun=0 writes, default validates only. */
  @Post('products/import')
  @Roles(['content', 'ops'])
  @HttpCode(200)
  importCsv(
    @Req() req: AdminRequest,
    @Query({ schema: z.object({ dryRun: z.enum(['0', '1']).default('1') }).strict() })
    q: { dryRun: '0' | '1' },
    @Body() body: unknown,
  ) {
    return this.svc.importProductsCsv(csvBody(body), q.dryRun === '1', staffOf(req).email);
  }
}
