import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { UpdateTenantSettingsDto } from './dto/update-settings.dto';

const SELECT = {
  requireEmailVerification: true,
  requireCustomerApproval: true,
  allowCustomerRegistration: true,
  autoApproveApplications: true,
  requirePaymentVerification: true,
  timezone: true,
  currency: true,
  settingsJson: true,
  updatedAt: true,
} as const;

@Injectable()
export class TenantSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(tenantId: string) {
    const s = await this.prisma.withTenant(tenantId, (tx) => tx.tenantSettings.findUnique({ where: { tenantId }, select: SELECT }));
    if (!s) throw new NotFoundException('Tenant settings not found');
    return present(s);
  }

  /** Only callers holding tenant.settings.update reach this (enforced by the controller policy). */
  async update(auth: AuthContext, dto: UpdateTenantSettingsDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const before = await tx.tenantSettings.findUnique({ where: { tenantId }, select: SELECT });
      if (!before) throw new NotFoundException('Tenant settings not found');
      const json = (before.settingsJson ?? {}) as Record<string, unknown>;
      const { branding, ...flat } = dto;
      const settingsJson = branding
        ? { ...json, branding: { ...((json.branding as object) ?? {}), ...stripUndefined(branding) } }
        : json;
      const after = await tx.tenantSettings.update({
        where: { tenantId },
        data: { ...flat, settingsJson: settingsJson as Prisma.InputJsonValue },
        select: SELECT,
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'tenant.settings.update', entityType: 'tenant_settings', entityId: tenantId,
        oldValues: present(before), newValues: present(after), ipAddress: ip,
      });
      return present(after);
    });
  }
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function present(s: { settingsJson: Prisma.JsonValue } & Record<string, unknown>) {
  const { settingsJson, ...rest } = s;
  const json = (settingsJson ?? {}) as Record<string, unknown>;
  return { ...rest, branding: (json.branding as object) ?? {} };
}
