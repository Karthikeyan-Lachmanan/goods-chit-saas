import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { BrandingDto, UpdateTenantSettingsDto } from './dto/update-settings.dto';
import { readSupportPhones } from './tenant-branding.service';
import { logoUrl } from './tenant-logo.service';
import { paymentQrUrl } from './tenant-payment-qr.service';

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
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { tenantSlug: true } });
    return this.prisma.withTenant(tenantId, async (tx) => {
      const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: SELECT });
      if (!s) throw new NotFoundException('Tenant settings not found');
      const logo = await tx.tenantLogo.findUnique({ where: { tenantId }, select: { updatedAt: true } });
      const qr = await tx.tenantPaymentQr.findUnique({ where: { tenantId }, select: { updatedAt: true } });
      return { ...present(s), logoUrl: logoUrl(tenant.tenantSlug, logo?.updatedAt), paymentQrUrl: paymentQrUrl(tenant.tenantSlug, qr?.updatedAt) };
    });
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
        ? { ...json, branding: { ...((json.branding as object) ?? {}), ...stripUndefined(normalizeBranding(branding)) } }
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

/** A new phone list also rewrites the legacy single `supportPhone` (its first number). */
function normalizeBranding(b: BrandingDto): Record<string, unknown> {
  if (!b.supportPhones) return { ...b };
  const supportPhones = b.supportPhones
    .map((p) => ({ label: p.label?.trim() || null, number: p.number.trim() }))
    .filter((p) => p.number);
  return { ...b, supportPhones, supportPhone: supportPhones[0]?.number ?? null };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function present(s: { settingsJson: Prisma.JsonValue } & Record<string, unknown>) {
  const { settingsJson, ...rest } = s;
  const json = (settingsJson ?? {}) as Record<string, unknown>;
  const branding = (json.branding as Record<string, unknown>) ?? {};
  return { ...rest, branding: { ...branding, supportPhones: readSupportPhones(branding) } };
}
