import { Body, Controller, Delete, Get, Param, Patch, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, CurrentTenant, Public, RequirePermissions, TenantPublic } from '../../common/decorators/access.decorators';
import type { AuthContext, ResolvedTenant } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { UpdateTenantSettingsDto, UploadLogoDto, UploadPaymentQrDto } from './dto/update-settings.dto';
import { TenantBrandingService } from './tenant-branding.service';
import { TenantLogoService } from './tenant-logo.service';
import { TenantPaymentQrService } from './tenant-payment-qr.service';
import { TenantSettingsService } from './tenant-settings.service';

@ApiTags('tenant settings')
@ApiBearerAuth()
@Controller('tenant/settings')
export class TenantSettingsController {
  constructor(
    private readonly settings: TenantSettingsService,
    private readonly logos: TenantLogoService,
    private readonly qrs: TenantPaymentQrService,
  ) {}

  @RequirePermissions('tenant.settings.view')
  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.settings.get(auth.tenantId!);
  }

  @RequirePermissions('tenant.settings.update')
  @Patch()
  update(@CurrentAuth() auth: AuthContext, @Body() dto: UpdateTenantSettingsDto, @ClientIp() ip: string | null) {
    return this.settings.update(auth, dto, ip);
  }

  @RequirePermissions('tenant.settings.update')
  @Put('logo')
  uploadLogo(@CurrentAuth() auth: AuthContext, @Body() dto: UploadLogoDto, @ClientIp() ip: string | null) {
    return this.logos.upload(auth, dto.data, ip);
  }

  @RequirePermissions('tenant.settings.update')
  @Delete('logo')
  removeLogo(@CurrentAuth() auth: AuthContext, @ClientIp() ip: string | null) {
    return this.logos.remove(auth, ip);
  }

  /** QR code customers scan to pay (UPI etc.). The UPI ID / number itself is `branding.paymentUpi`. */
  @RequirePermissions('tenant.settings.update')
  @Put('payment-qr')
  uploadPaymentQr(@CurrentAuth() auth: AuthContext, @Body() dto: UploadPaymentQrDto, @ClientIp() ip: string | null) {
    return this.qrs.upload(auth, dto.data, ip);
  }

  @RequirePermissions('tenant.settings.update')
  @Delete('payment-qr')
  removePaymentQr(@CurrentAuth() auth: AuthContext, @ClientIp() ip: string | null) {
    return this.qrs.remove(auth, ip);
  }
}

/**
 * Logo image by business slug. Plain <img> requests cannot send the workspace header
 * the central portal uses, so the business is named in the path and this works on any host.
 */
@ApiTags('public')
@Controller('public/tenants')
export class PublicTenantLogoController {
  constructor(
    private readonly logos: TenantLogoService,
    private readonly qrs: TenantPaymentQrService,
  ) {}

  @Public()
  @Get(':slug/logo')
  async logo(@Param('slug') slug: string, @Query('v') v: string | undefined, @Res() res: Response) {
    sendImage(res, await this.logos.read(slug), v);
  }

  @Public()
  @Get(':slug/payment-qr')
  async paymentQr(@Param('slug') slug: string, @Query('v') v: string | undefined, @Res() res: Response) {
    sendImage(res, await this.qrs.read(slug), v);
  }
}

function sendImage(res: Response, img: { content: Buffer; mimeType: string }, v: string | undefined) {
  res.setHeader('Content-Type', img.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  // Versioned URLs change on every upload, so they can be cached for good.
  res.setHeader('Cache-Control', v ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
  res.send(img.content);
}

/** Public tenant info for the resolved host (tenant domain, or central portal + X-Tenant-Slug). */
@ApiTags('public')
@Controller('public/tenant')
export class PublicTenantController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branding: TenantBrandingService,
  ) {}

  @TenantPublic()
  @Get()
  async get(@CurrentTenant() tenant: ResolvedTenant) {
    const t = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenant.id },
      select: { tenantName: true, tenantSlug: true },
    });
    return { name: t.tenantName, slug: t.tenantSlug };
  }

  /** Branding plus the registration policy the customer portal needs to render the right flow. */
  @TenantPublic()
  @Get('branding')
  async getBranding(@CurrentTenant() tenant: ResolvedTenant) {
    const b = await this.branding.load(tenant.id);
    return {
      name: b.name,
      slug: b.slug,
      displayName: b.displayName,
      primaryColor: b.primaryColor,
      supportEmail: b.supportEmail,
      supportPhone: b.supportPhone,
      supportPhones: b.supportPhones,
      logoUrl: b.logoUrl,
      /** How customers pay: a UPI ID / number and/or a QR code. Null when not set. */
      paymentUpi: b.paymentUpi,
      paymentQrUrl: b.paymentQrUrl,
      defaultLocale: b.defaultLocale,
      registration: {
        open: b.allowCustomerRegistration,
        requiresEmailVerification: b.requireEmailVerification,
        requiresApproval: b.requireCustomerApproval,
        /** Plan applications from active customers are confirmed instantly. */
        instantEnrollment: b.autoApproveApplications,
      },
    };
  }
}
