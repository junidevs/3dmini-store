import type { Market } from '@3dmini/contracts';
import { Controller, Get, Header, Inject } from '@nestjs/common';
import { MarketsService } from './markets.service.js';

@Controller('markets')
export class MarketsController {
  constructor(@Inject(MarketsService) private readonly marketsService: MarketsService) {}

  @Get()
  @Header('cache-control', 'public, max-age=60')
  list(): Promise<Market[]> {
    return this.marketsService.enabled();
  }
}
