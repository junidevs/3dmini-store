import { Module } from '@nestjs/common';
import { SupportService } from './support.service.js';

/** Support context: tickets and help-wizard messages. */
@Module({ providers: [SupportService], exports: [SupportService] })
export class SupportModule {}
