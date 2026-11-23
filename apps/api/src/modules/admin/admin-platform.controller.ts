import {
  auditQuerySchema,
  countryParamSchema,
  flagUpdateSchema,
  localeSchema,
  marketUpdateSchema,
  pageCreateInputSchema,
  pageDraftInputSchema,
  settingUpdateSchema,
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
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AdminPlatformService } from './admin-platform.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const id = z.uuid();
const settingKey = z
  .string()
  .regex(/^[a-z0-9_.]+$/)
  .max(80);
const flagKey = z
  .string()
  .regex(/^[a-z0-9_.]+$/)
  .max(80);

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminPlatformController {
  constructor(@Inject(AdminPlatformService) private readonly platform: AdminPlatformService) {}

  /** Settings are owner-only here; per-key owner roles are enforced in S10 hardening. */
  @Put('settings/:key')
  @Roles([])
  updateSetting(
    @Req() req: AdminRequest,
    @Param('key', { schema: settingKey }) key: string,
    @Body({ schema: settingUpdateSchema }) body: z.infer<typeof settingUpdateSchema>,
  ) {
    return this.platform.updateSetting(key, body.value, staffOf(req).email);
  }

  @Get('settings/:key/history')
  @Header('cache-control', 'no-store')
  settingHistory(@Param('key', { schema: settingKey }) key: string) {
    return this.platform.settingHistory(key);
  }

  @Put('flags/:key')
  @Roles(['ops'])
  @HttpCode(204)
  async setFlag(
    @Req() req: AdminRequest,
    @Param('key', { schema: flagKey }) key: string,
    @Body({ schema: flagUpdateSchema }) body: z.infer<typeof flagUpdateSchema>,
  ): Promise<void> {
    await this.platform.setFlag(key, body.enabled, staffOf(req).email);
  }

  @Put('markets/:code')
  @Roles([])
  @HttpCode(204)
  async updateMarket(
    @Req() req: AdminRequest,
    @Param('code', { schema: countryParamSchema }) code: string,
    @Body({ schema: marketUpdateSchema }) body: z.infer<typeof marketUpdateSchema>,
  ): Promise<void> {
    await this.platform.updateMarket(code, body, staffOf(req).email);
  }

  @Get('pages')
  @Roles(['content'])
  @Header('cache-control', 'no-store')
  listPages() {
    return this.platform.listPages();
  }

  @Post('pages')
  @Roles(['content'])
  createPage(
    @Req() req: AdminRequest,
    @Body({ schema: pageCreateInputSchema }) body: z.infer<typeof pageCreateInputSchema>,
  ) {
    return this.platform.createPage(body.key, staffOf(req).email);
  }

  @Get('pages/:id')
  @Roles(['content'])
  @Header('cache-control', 'no-store')
  getPage(@Param('id', { schema: id }) pageId: string) {
    return this.platform.getPage(pageId);
  }

  @Put('pages/:id/draft/:locale')
  @Roles(['content'])
  saveDraft(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) pageId: string,
    @Param('locale', { schema: localeSchema }) locale: 'pl' | 'en',
    @Body({ schema: pageDraftInputSchema }) body: z.infer<typeof pageDraftInputSchema>,
  ) {
    return this.platform.saveDraft(pageId, locale, body.blocks, staffOf(req).email);
  }

  @Post('pages/:id/publish/:locale')
  @Roles(['content'])
  @HttpCode(204)
  async publish(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) pageId: string,
    @Param('locale', { schema: localeSchema }) locale: 'pl' | 'en',
  ): Promise<void> {
    await this.platform.publish(pageId, locale, staffOf(req).email);
  }

  @Post('pages/:id/restore/:versionId')
  @Roles(['content'])
  @HttpCode(204)
  async restore(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) pageId: string,
    @Param('versionId', { schema: id }) versionId: string,
  ): Promise<void> {
    await this.platform.restore(pageId, versionId, staffOf(req).email);
  }

  @Get('audit')
  @Roles([])
  @Header('cache-control', 'no-store')
  auditLog(@Query({ schema: auditQuerySchema }) query: z.infer<typeof auditQuerySchema>) {
    return this.platform.auditLog(query);
  }
}
