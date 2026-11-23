import { MARKET_COOKIE, type Market, resolveMarket } from '@3dmini/contracts';
import { type DbHandle, markets } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { DB } from '../../database/database.module.js';

const CACHE_MS = 30_000;

/** Resolves market -> currency on the server for every request (ADR-0002 / ADR-0021). */
@Injectable()
export class MarketsService {
  private cache: { at: number; markets: Market[] } | undefined;

  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  /** Called after admin changes so the next request sees them immediately. */
  invalidate(): void {
    this.cache = undefined;
  }

  async enabled(): Promise<Market[]> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.markets;
    const rows = await this.handle.db
      .select()
      .from(markets)
      .where(eq(markets.enabled, true))
      .orderBy(markets.countryCode);
    const list = rows.map((r) => ({
      countryCode: r.countryCode,
      currency: r.currency as Market['currency'],
      enabled: r.enabled,
    }));
    this.cache = { at: Date.now(), markets: list };
    return list;
  }

  /** Order: explicit ?country, `market` cookie, Cloudflare geo-IP header, then PL. */
  async forRequest(request: FastifyRequest, explicitCountry?: string): Promise<Market> {
    const cookie = (request.cookies as Record<string, string | undefined> | undefined)?.[
      MARKET_COOKIE
    ];
    const geo = request.headers['cf-ipcountry'];
    return resolveMarket(await this.enabled(), [
      explicitCountry,
      cookie,
      typeof geo === 'string' ? geo : undefined,
    ]);
  }
}
