import { adminMediaUpdateSchema } from '@3dmini/contracts';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ProblemException } from '../../common/problem.js';
import { AdminMediaService } from './admin-media.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const id = z.uuid();
const kindSchema = z.enum(['image', 'poster', 'glb']);

@Controller('admin/products/:productId/media')
@UseGuards(AdminGuard)
@Roles(['content'])
export class AdminMediaController {
  constructor(@Inject(AdminMediaService) private readonly media: AdminMediaService) {}

  /** multipart/form-data: field `kind` (image | poster | glb) before the `file` field. */
  @Post()
  async upload(@Req() req: AdminRequest, @Param('productId', { schema: id }) productId: string) {
    if (!req.isMultipart()) throw ProblemException.unprocessable('Expected multipart/form-data');
    const file = await req.file();
    if (!file) throw ProblemException.unprocessable('Missing file');
    const rawKind = (file.fields.kind as { value?: unknown } | undefined)?.value;
    const kind = kindSchema.safeParse(
      rawKind ?? (file.filename.toLowerCase().endsWith('.glb') ? 'glb' : 'image'),
    );
    if (!kind.success) throw ProblemException.unprocessable('Invalid kind');
    let data: Buffer;
    try {
      data = await file.toBuffer();
    } catch {
      throw new ProblemException({
        type: 'https://errors.3dmini.invalid/too-large',
        title: 'Payload Too Large',
        status: 413,
      });
    }
    return this.media.upload(productId, kind.data, data, staffOf(req).email);
  }

  @Put(':mediaId')
  @HttpCode(204)
  async update(
    @Req() req: AdminRequest,
    @Param('productId', { schema: id }) productId: string,
    @Param('mediaId', { schema: id }) mediaId: string,
    @Body({ schema: adminMediaUpdateSchema }) body: z.infer<typeof adminMediaUpdateSchema>,
  ): Promise<void> {
    await this.media.update(productId, mediaId, body, staffOf(req).email);
  }

  @Delete(':mediaId')
  @HttpCode(204)
  async remove(
    @Req() req: AdminRequest,
    @Param('productId', { schema: id }) productId: string,
    @Param('mediaId', { schema: id }) mediaId: string,
  ): Promise<void> {
    await this.media.remove(productId, mediaId, staffOf(req).email);
  }
}
