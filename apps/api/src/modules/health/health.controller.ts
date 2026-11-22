import type { DbHandle } from '@3dmini/db';
import { Controller, Get, HttpCode, Inject, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '../../database/database.module.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  @Get('live')
  @HttpCode(200)
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; migrations: number }> {
    try {
      const result = await this.handle.db.execute<{ count: string }>(
        sql`select count(*)::text as count from drizzle.__drizzle_migrations`,
      );
      return { status: 'ok', migrations: Number(result.rows[0]?.count ?? 0) };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
