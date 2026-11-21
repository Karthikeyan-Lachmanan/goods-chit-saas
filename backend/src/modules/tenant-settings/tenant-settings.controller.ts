import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, CurrentTenant, RequirePermissions, TenantPublic } from '../../common/decorators/access.decorators';
import type { AuthContext, ResolvedTenant } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { UpdateTenantSettingsDto } from './dto/update-settings.dto';
import { TenantBrandingService } from './tenant-branding.service';
import { TenantSettingsService } from './tenant-settings.service';

@ApiTags('tenant settings')
@ApiBearerAuth()
@Controller('tenant/settings')
export class TenantSettingsController {
  constructor(private readonly settings: TenantSettingsService) {}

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
