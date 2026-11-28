import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { PasskeysService } from './passkeys.service.js';

/** Identity context: customer sessions, magic links, passkeys (ADR-0007). */
@Module({
  providers: [AuthService, PasskeysService],
  exports: [AuthService, PasskeysService],
})
export class IdentityModule {}
