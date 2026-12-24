/**
 * Direct-DB audit-log writer, replacing @rocketcrm/authz's AuthzAuditEmitter
 * (packages/authz/src/audit.emitter.ts), which POSTed decision events over
 * HTTP to audit-service's event-ingest endpoint (which then mapped them onto
 * an AuditLog row via services/audit-service/src/modules/audit/event-audit-map.ts).
 * That whole hop collapses to one direct Prisma write.
 *
 * Same at-most-once, fire-and-forget semantics as the source: a write
 * failure is logged and swallowed here, never surfaced to (or awaited by) the
 * caller — an audit outage must never fail the request it's auditing.
 */
import { prisma } from '@rocketcrm/db';
import type { AuditAction, Prisma } from '@rocketcrm/db';

export interface AuditLogEntry {
  tenantId: string;
  userId?: string | null;
  module: string;
  entity: string;
  entityId?: string | null;
  action: AuditAction;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeValue?: Prisma.InputJsonValue | null;
  afterValue?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue | null;
  correlationId?: string | null;
}

/** Write one AuditLog row. Never throws — failures are logged and swallowed. */
export async function writeAuditLog(entry: AuditLogEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: entry.tenantId,
        userId: entry.userId ?? undefined,
        module: entry.module,
        entity: entry.entity,
        entityId: entry.entityId ?? undefined,
        action: entry.action,
        ipAddress: entry.ipAddress ?? undefined,
        userAgent: entry.userAgent ?? undefined,
        beforeValue: entry.beforeValue ?? undefined,
        afterValue: entry.afterValue ?? undefined,
        metadata: entry.metadata ?? undefined,
        correlationId: entry.correlationId ?? undefined,
      },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[audit] failed to write audit log entry', {
      module: entry.module,
      entity: entry.entity,
      action: entry.action,
      error,
    });
  }
}
