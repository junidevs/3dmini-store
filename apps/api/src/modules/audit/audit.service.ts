import { type Executor, auditLogs } from '@3dmini/db';
import { Injectable } from '@nestjs/common';

export interface AuditEntry {
  actor: string;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: unknown;
}

/** Append-only audit log (hash-chained by a DB trigger). Call inside the business transaction. */
@Injectable()
export class AuditService {
  async record(tx: Executor, entry: AuditEntry): Promise<void> {
    await tx.insert(auditLogs).values({
      actorType: 'staff',
      actorId: entry.actor,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      diff: entry.diff ?? null,
    });
  }
}
