import { Global, Module } from '@nestjs/common';
import { IdempotencyService } from '../../common/idempotency.service.js';
import { AdminGuard } from '../admin/admin.guard.js';
import { AuditService } from '../audit/audit.service.js';
import { StorageService } from '../storage/storage.service.js';

/** Cross-cutting services every module may use: audit log, StoragePort, idempotency, guards. */
@Global()
@Module({
  providers: [AuditService, StorageService, IdempotencyService, AdminGuard],
  exports: [AuditService, StorageService, IdempotencyService, AdminGuard],
})
export class CoreModule {}
