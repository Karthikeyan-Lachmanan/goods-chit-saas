import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService, Tx } from '../../database/prisma.service';
import type { EmailLayout } from '../../email/email.service';
import { logoUrl } from './tenant-logo.service';
import { paymentQrUrl } from './tenant-payment-qr.service';

export interface TenantBranding {
  name: string;
  slug: string;
  displayName: string;
  primaryColor: string | null;
  supportEmail: string | null;
  /** First support number (kept for emails and older clients). */
  supportPhone: string | null;
  supportPhones: SupportPhone[];
  /** Cache-busted logo address, or null when the business has none. */
  logoUrl: string | null;
  /** UPI ID / number customers pay to (free text), or null. */
  paymentUpi: string | null;
  /** Cache-busted payment QR address, or null when none is uploaded. */
  paymentQrUrl: string | null;
  defaultLocale: 'en' | 'ta';
}

export interface SupportPhone {
  label: string | null;
  number: string;
}

/** Support numbers from stored branding; falls back to the single legacy `supportPhone`. */
export function readSupportPhones(b: Record<string, unknown>): SupportPhone[] {
  if (Array.isArray(b.supportPhones)) {
    return (b.supportPhones as Array<{ label?: unknown; number?: unknown }>)
      .filter((p) => typeof p?.number === 'string' && p.number.trim())
      .map((p) => ({ label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : null, number: (p.number as string).trim() }));
  }
  return typeof b.supportPhone === 'string' && b.supportPhone.trim() ? [{ label: null, number: b.supportPhone.trim() }] : [];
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
      const phones = readSupportPhones(b);
      const logo = await db.tenantLogo.findUnique({ where: { tenantId }, select: { updatedAt: true } });
      const qr = await db.tenantPaymentQr.findUnique({ where: { tenantId }, select: { updatedAt: true } });
      return {
        name: t.tenantName,
        slug: t.tenantSlug,
        displayName: b.displayName || t.tenantName,
        primaryColor: b.primaryColor ?? null,
        supportEmail: b.supportEmail ?? null,
        supportPhone: phones[0]?.number ?? null,
        supportPhones: phones,
        logoUrl: logoUrl(t.tenantSlug, logo?.updatedAt),
        paymentUpi: b.paymentUpi?.trim() || null,
        paymentQrUrl: paymentQrUrl(t.tenantSlug, qr?.updatedAt),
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
