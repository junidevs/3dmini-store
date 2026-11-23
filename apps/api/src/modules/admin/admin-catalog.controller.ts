import {
  type AdminCategoryInput,
  type AdminPricesInput,
  type AdminProductInput,
  type AdminVariantInput,
  type StockAdjustmentInput,
  adminCategoryInputSchema,
  adminListQuerySchema,
  adminPricesInputSchema,
  adminProductInputSchema,
  adminVariantInputSchema,
  stockAdjustmentInputSchema,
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
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AdminCatalogService } from './admin-catalog.service.js';
import { type AdminRequest, AdminGuard, Roles, staffOf } from './admin.guard.js';

const id = z.uuid();

@Controller('admin')
@UseGuards(AdminGuard)
@Roles(['content', 'ops'])
export class AdminCatalogController {
  constructor(@Inject(AdminCatalogService) private readonly catalog: AdminCatalogService) {}

  // categories
  @Get('categories')
  @Header('cache-control', 'no-store')
  listCategories() {
    return this.catalog.listCategories();
  }

  @Get('categories/:id')
  @Header('cache-control', 'no-store')
  getCategory(@Param('id', { schema: id }) categoryId: string) {
    return this.catalog.getCategory(categoryId);
  }

  @Post('categories')
  @Roles(['content'])
  createCategory(
    @Req() req: AdminRequest,
    @Body({ schema: adminCategoryInputSchema }) body: AdminCategoryInput,
  ) {
    return this.catalog.createCategory(body, staffOf(req).email);
  }

  @Put('categories/:id')
  @Roles(['content'])
  @HttpCode(204)
  async updateCategory(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) categoryId: string,
    @Body({ schema: adminCategoryInputSchema }) body: AdminCategoryInput,
  ): Promise<void> {
    await this.catalog.updateCategory(categoryId, body, staffOf(req).email);
  }

  @Delete('categories/:id')
  @Roles(['content'])
  @HttpCode(204)
  async deleteCategory(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) categoryId: string,
  ): Promise<void> {
    await this.catalog.deleteCategory(categoryId, staffOf(req).email);
  }

  // products
  @Get('products')
  @Header('cache-control', 'no-store')
  listProducts(
    @Query({ schema: adminListQuerySchema }) query: z.infer<typeof adminListQuerySchema>,
  ) {
    return this.catalog.listProducts(query);
  }

  @Get('products/:id')
  @Header('cache-control', 'no-store')
  getProduct(@Param('id', { schema: id }) productId: string) {
    return this.catalog.getProduct(productId);
  }

  @Post('products')
  @Roles(['content'])
  createProduct(
    @Req() req: AdminRequest,
    @Body({ schema: adminProductInputSchema }) body: AdminProductInput,
  ) {
    return this.catalog.createProduct(body, staffOf(req).email);
  }

  @Put('products/:id')
  @Roles(['content'])
  @HttpCode(204)
  async updateProduct(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) productId: string,
    @Body({ schema: adminProductInputSchema }) body: AdminProductInput,
  ): Promise<void> {
    await this.catalog.updateProduct(productId, body, staffOf(req).email);
  }

  @Delete('products/:id')
  @Roles(['content'])
  deleteProduct(@Req() req: AdminRequest, @Param('id', { schema: id }) productId: string) {
    return this.catalog.deleteProduct(productId, staffOf(req).email);
  }

  // variants
  @Post('products/:id/variants')
  @Roles(['content'])
  createVariant(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) productId: string,
    @Body({ schema: adminVariantInputSchema }) body: AdminVariantInput,
  ) {
    return this.catalog.createVariant(productId, body, staffOf(req).email);
  }

  @Put('variants/:id')
  @Roles(['content'])
  @HttpCode(204)
  async updateVariant(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) variantId: string,
    @Body({ schema: adminVariantInputSchema }) body: AdminVariantInput,
  ): Promise<void> {
    await this.catalog.updateVariant(variantId, body, staffOf(req).email);
  }

  @Delete('variants/:id')
  @Roles(['content'])
  @HttpCode(204)
  async deleteVariant(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) variantId: string,
  ): Promise<void> {
    await this.catalog.deleteVariant(variantId, staffOf(req).email);
  }

  /** Price changes are owner-only (step-up auth arrives with staff passkeys, ADR-0007). */
  @Put('variants/:id/prices')
  @Roles([])
  @HttpCode(204)
  async setPrices(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) variantId: string,
    @Body({ schema: adminPricesInputSchema }) body: AdminPricesInput,
  ): Promise<void> {
    await this.catalog.setPrices(variantId, body, staffOf(req).email);
  }

  @Post('variants/:id/stock-adjustments')
  @Roles(['ops', 'production'])
  adjustStock(
    @Req() req: AdminRequest,
    @Param('id', { schema: id }) variantId: string,
    @Body({ schema: stockAdjustmentInputSchema }) body: StockAdjustmentInput,
  ) {
    return this.catalog.adjustStock(variantId, body, staffOf(req).email);
  }

  @Get('stock')
  @Header('cache-control', 'no-store')
  stock() {
    return this.catalog.stockOverview();
  }

  @Get('variants/:id/stock-movements')
  @Header('cache-control', 'no-store')
  stockMovements(@Param('id', { schema: id }) variantId: string) {
    return this.catalog.stockMovements(variantId);
  }
}
