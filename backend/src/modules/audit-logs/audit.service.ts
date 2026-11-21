import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, Tx } from '../../database/prisma.service';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
}

const toJson = (v: unknown) =>
  v === undefined || v === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

/**
 * Append-only audit trail. Tenant entries must be written with the tenant
 * transaction of the change they describe, so the audit record commits or
 * rolls back together with the change.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async tenant(tx: Tx, tenantId: string, e: AuditEntry): Promise<void> {
    await tx.auditLog.create({
      data: {
        tenantId,
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        oldValues: toJson(e.oldValues),
        newValues: toJson(e.newValues),
        ipAddress: e.ipAddress?.slice(0, 64) ?? null,
      },
    });
  }

  async platform(
    e: AuditEntry & { targetTenantId?: string | null },
    db: Pick<Tx, 'platformAuditLog'> = this.prisma,
  ): Promise<void> {
    await db.platformAuditLog.create({
      data: {
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        targetTenantId: e.targetTenantId ?? null,
        oldValues: toJson(e.oldValues),
        newValues: toJson(e.newValues),
        ipAddress: e.ipAddress?.slice(0, 64) ?? null,
      },
    });
  }
}
