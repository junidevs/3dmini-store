import {
  type DbHandle,
  categories,
  featureFlags,
  inventoryLevels,
  markets,
  pageVersions,
  products,
} from '@3dmini/db';
import { Controller, Get, Header, Inject, Req, UseGuards } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { DB } from '../../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { AdminGuard, type AdminRequest, type StaffIdentity } from './admin.guard.js';

/** Read-only admin endpoints for the Phase 2 skeleton; editing arrives with S1/S10. */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  @Get('me')
  @Header('cache-control', 'no-store')
  me(@Req() request: AdminRequest): StaffIdentity | null {
    return request.staff ?? null;
  }

  @Get('summary')
  @Header('cache-control', 'no-store')
  async summary() {
    const db = this.handle.db;
    const [
      productCount,
      categoryCount,
      placeholderProducts,
      placeholderCategories,
      placeholderPages,
      stock,
    ] = await Promise.all([
      db.$count(products),
      db.$count(categories),
      db.$count(products, eq(products.isPlaceholder, true)),
      db.$count(categories, eq(categories.isPlaceholder, true)),
      db.$count(
        pageVersions,
        and(eq(pageVersions.isPlaceholder, true), eq(pageVersions.status, 'published')),
      ),
      db
        .select({
          onHand: sql<number>`coalesce(sum(${inventoryLevels.onHand}), 0)::int`,
          reserved: sql<number>`coalesce(sum(${inventoryLevels.reserved}), 0)::int`,
        })
        .from(inventoryLevels),
    ]);
    return {
      products: productCount,
      categories: categoryCount,
      stock: stock[0] ?? { onHand: 0, reserved: 0 },
      launchChecklist: {
        placeholderProducts,
        placeholderCategories,
        placeholderPublishedPages: placeholderPages,
        ready: placeholderProducts + placeholderCategories + placeholderPages === 0,
      },
    };
  }

  @Get('settings')
  @Header('cache-control', 'no-store')
  settingsList() {
    return this.settings.describe();
  }

  @Get('flags')
  @Header('cache-control', 'no-store')
  flags() {
    return this.handle.db.select().from(featureFlags).orderBy(asc(featureFlags.key)).limit(200);
  }

  @Get('markets')
  @Header('cache-control', 'no-store')
  marketsList() {
    return this.handle.db.select().from(markets).orderBy(asc(markets.countryCode)).limit(300);
  }
}
