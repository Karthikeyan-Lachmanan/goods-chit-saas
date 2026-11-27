import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

/** Raw bytes; the browser resizes logos to ~256px WebP first, which is usually 5-30 KB. */
export const MAX_LOGO_BYTES = 64 * 1024;

export type LogoMime = 'image/webp' | 'image/png' | 'image/jpeg';

/** Identify the image from its magic bytes (never trust the declared type). SVG is not accepted. */
export function sniffImage(buf: Buffer): LogoMime | null {
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

/** Decodes and validates an uploaded base64 image (a data: URL prefix is accepted). */
export function decodeImage(base64: string, maxBytes: number, label: string): { content: Buffer<ArrayBuffer>; mimeType: LogoMime } {
  const clean = base64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) throw new BadRequestException(`${label} must be base64-encoded image data`);
  const content = Buffer.from(clean, 'base64');
  if (content.length === 0) throw new BadRequestException(`${label} is empty`);
  if (content.length > maxBytes) throw new PayloadTooLargeException(`${label} must be ${maxBytes / 1024} KB or smaller`);
  const mimeType = sniffImage(content);
  if (!mimeType) throw new BadRequestException(`${label} must be a PNG, JPEG or WebP image`);
  return { content, mimeType };
}

/** Public, cache-busted address of a logo. Works on any host (it names the business by slug). */
export function logoUrl(slug: string, updatedAt: Date | null | undefined): string | null {
  return updatedAt ? `/api/v1/public/tenants/${encodeURIComponent(slug)}/logo?v=${updatedAt.getTime()}` : null;
}

/**
 * Business logos stored in Postgres. The free app host has an ephemeral disk, so
 * files written there vanish on every deploy or restart; the database persists.
 */
@Injectable()
export class TenantLogoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Logo version for a tenant, inside an existing tenant transaction. */
  async updatedAt(tx: Tx, tenantId: string): Promise<Date | null> {
    const row = await tx.tenantLogo.findUnique({ where: { tenantId }, select: { updatedAt: true } });
    return row?.updatedAt ?? null;
  }

  async urlFor(tenantId: string, slug: string, tx?: Tx): Promise<string | null> {
    const at = tx ? await this.updatedAt(tx, tenantId) : await this.prisma.withTenant(tenantId, (t) => this.updatedAt(t, tenantId));
    return logoUrl(slug, at);
  }

  async upload(auth: AuthContext, base64: string, ip: string | null): Promise<{ logoUrl: string | null }> {
    const tenantId = auth.tenantId!;
    const { content, mimeType } = decodeImage(base64, MAX_LOGO_BYTES, 'Logo');

    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { tenantSlug: true } });
    return this.prisma.withTenant(tenantId, async (tx) => {
      const saved = await tx.tenantLogo.upsert({
        where: { tenantId },
        create: { tenantId, content, mimeType, byteSize: content.length },
        update: { content, mimeType, byteSize: content.length },
        select: { updatedAt: true },
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'tenant.logo.update', entityType: 'tenant_logo', entityId: tenantId,
        newValues: { mimeType, byteSize: content.length }, ipAddress: ip,
      });
      return { logoUrl: logoUrl(tenant.tenantSlug, saved.updatedAt) };
    });
  }

  async remove(auth: AuthContext, ip: string | null): Promise<{ logoUrl: null }> {
    const tenantId = auth.tenantId!;
    await this.prisma.withTenant(tenantId, async (tx) => {
      const { count } = await tx.tenantLogo.deleteMany({ where: { tenantId } });
      if (count) {
        await this.audit.tenant(tx, tenantId, {
          actorId: auth.userId, action: 'tenant.logo.remove', entityType: 'tenant_logo', entityId: tenantId, ipAddress: ip,
        });
      }
    });
    return { logoUrl: null };
  }

  /** Public read by slug: only active businesses serve a logo. */
  async read(slug: string): Promise<{ content: Buffer; mimeType: string; updatedAt: Date }> {
    const tenant = await this.prisma.tenant.findUnique({ where: { tenantSlug: slug.toLowerCase() }, select: { id: true, status: true } });
    if (!tenant || tenant.status !== 'ACTIVE') throw new NotFoundException('Logo not found');
    const logo = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.tenantLogo.findUnique({ where: { tenantId: tenant.id }, select: { content: true, mimeType: true, updatedAt: true } }),
    );
    if (!logo) throw new NotFoundException('Logo not found');
    return { content: Buffer.from(logo.content), mimeType: logo.mimeType, updatedAt: logo.updatedAt };
  }
}
