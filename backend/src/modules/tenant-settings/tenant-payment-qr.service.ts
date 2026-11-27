import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { decodeImage } from './tenant-logo.service';

/**
 * QR codes need crisp edges, so they get a little more room than logos. The browser shrinks
 * them first; base64 of this still fits the API's default 100 KB JSON body limit.
 */
export const MAX_PAYMENT_QR_BYTES = 72 * 1024;

/** Public, cache-busted address of a payment QR. Works on any host (it names the business by slug). */
export function paymentQrUrl(slug: string, updatedAt: Date | null | undefined): string | null {
  return updatedAt ? `/api/v1/public/tenants/${encodeURIComponent(slug)}/payment-qr?v=${updatedAt.getTime()}` : null;
}

/** The payment QR code shown to customers on the join and "my chit" pages. */
@Injectable()
export class TenantPaymentQrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async upload(auth: AuthContext, base64: string, ip: string | null): Promise<{ paymentQrUrl: string | null }> {
    const tenantId = auth.tenantId!;
    const { content, mimeType } = decodeImage(base64, MAX_PAYMENT_QR_BYTES, 'QR code');
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { tenantSlug: true } });
    return this.prisma.withTenant(tenantId, async (tx) => {
      const saved = await tx.tenantPaymentQr.upsert({
        where: { tenantId },
        create: { tenantId, content, mimeType, byteSize: content.length },
        update: { content, mimeType, byteSize: content.length },
        select: { updatedAt: true },
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'tenant.payment_qr.update', entityType: 'tenant_payment_qr', entityId: tenantId,
        newValues: { mimeType, byteSize: content.length }, ipAddress: ip,
      });
      return { paymentQrUrl: paymentQrUrl(tenant.tenantSlug, saved.updatedAt) };
    });
  }

  async remove(auth: AuthContext, ip: string | null): Promise<{ paymentQrUrl: null }> {
    const tenantId = auth.tenantId!;
    await this.prisma.withTenant(tenantId, async (tx) => {
      const { count } = await tx.tenantPaymentQr.deleteMany({ where: { tenantId } });
      if (count) {
        await this.audit.tenant(tx, tenantId, {
          actorId: auth.userId, action: 'tenant.payment_qr.remove', entityType: 'tenant_payment_qr', entityId: tenantId, ipAddress: ip,
        });
      }
    });
    return { paymentQrUrl: null };
  }

  /** Public read by slug: only active businesses serve a QR code. */
  async read(slug: string): Promise<{ content: Buffer; mimeType: string }> {
    const tenant = await this.prisma.tenant.findUnique({ where: { tenantSlug: slug.toLowerCase() }, select: { id: true, status: true } });
    if (!tenant || tenant.status !== 'ACTIVE') throw new NotFoundException('QR code not found');
    const qr = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.tenantPaymentQr.findUnique({ where: { tenantId: tenant.id }, select: { content: true, mimeType: true } }),
    );
    if (!qr) throw new NotFoundException('QR code not found');
    return { content: Buffer.from(qr.content), mimeType: qr.mimeType };
  }
}
