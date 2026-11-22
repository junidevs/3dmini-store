import { Controller, Get, Header, Inject } from '@nestjs/common';
import { SettingsService } from './settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(@Inject(SettingsService) private readonly settings: SettingsService) {}

  @Get('public')
  @Header('cache-control', 'public, max-age=30')
  publicSettings(): Record<string, unknown> {
    return this.settings.public();
  }
}
