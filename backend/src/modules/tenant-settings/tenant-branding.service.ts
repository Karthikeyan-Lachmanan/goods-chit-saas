import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService, Tx } from '../../database/prisma.service';
import type { EmailLayout } from '../../email/email.service';

export interface TenantBranding {
  name: string;
  slug: string;
  displayName: string;
  primaryColor: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  defaultLocale: 'en' | 'ta';
}

export interface RegistrationPolicy {
  allowCustomerRegistration: boolean;
  requireEmailVerification: boolean;
  requireCustomerApproval: boolean;
  autoApproveApplications: boolean;
}

/** Tenant-facing presentation data: public branding and the common email layout fields. */
@Injectable()
export class TenantBrandingService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async load(tenantId: string, tx?: Tx): Promise<TenantBranding & RegistrationPolicy> {
    const run = async (db: Tx) => {
      const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { tenantName: true, tenantSlug: true } });
      const s = await db.tenantSettings.findUnique({ where: { tenantId } });
      if (!t || !s) throw new NotFoundException('Tenant not found');
      const b = (s.settingsJson as { branding?: Record<string, string | null> } | null)?.branding ?? {};
      return {
        name: t.tenantName,
        slug: t.tenantSlug,
        displayName: b.displayName || t.tenantName,
        primaryColor: b.primaryColor ?? null,
        supportEmail: b.supportEmail ?? null,
        supportPhone: b.supportPhone ?? null,
        defaultLocale: (b.defaultLocale === 'ta' ? 'ta' : 'en') as 'en' | 'ta',
        allowCustomerRegistration: s.allowCustomerRegistration,
        requireEmailVerification: s.requireEmailVerification,
        requireCustomerApproval: s.requireCustomerApproval,
        autoApproveApplications: s.autoApproveApplications,
      };
    };
    return tx ? run(tx) : this.prisma.withTenant(tenantId, run);
  }

  emailLayout(b: TenantBranding): EmailLayout {
    return {
      platformName: this.config.platformName,
      tenantName: b.displayName,
      brandColor: b.primaryColor,
      supportEmail: b.supportEmail,
      supportPhone: b.supportPhone,
    };
  }
}
