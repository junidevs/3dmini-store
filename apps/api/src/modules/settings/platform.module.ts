import { Module } from '@nestjs/common';
import { MarketsController } from '../markets/markets.controller.js';
import { MarketsService } from '../markets/markets.service.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';

/** Platform context: settings registry, feature flags, markets (ADR-0015, ADR-0021). */
@Module({
  providers: [SettingsService, MarketsService],
  controllers: [SettingsController, MarketsController],
  exports: [SettingsService, MarketsService],
})
export class PlatformModule {}
