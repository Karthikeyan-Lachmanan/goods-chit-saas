import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ClientIp, CurrentAuth, PlatformAdmin } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { DomainService } from '../domains/domain.service';
import { AddDomainDto, UpdateDomainDto, UpdateSslStatusDto } from '../domains/dto/domain.dto';
import { CreateTenantDto, ListTenantsQuery, UpdateTenantDto, UpdateTenantStatusDto } from './dto/tenant.dto';
import { PlatformTenantsService } from './platform-tenants.service';

@ApiTags('platform')
@ApiBearerAuth()
@PlatformAdmin()
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly tenants: PlatformTenantsService,
    private readonly domains: DomainService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Post('tenants')
  create(@Body() dto: CreateTenantDto, @CurrentAuth() auth: AuthContext, @ClientIp() ip: string | null) {
    return this.tenants.create(dto, auth.userId, ip);
  }

  @Get('tenants')
  list(@Query() q: ListTenantsQuery) {
    return this.tenants.list(q);
  }

  @Get('tenants/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.get(id);
  }

  @Patch('tenants/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto, @CurrentAuth() auth: AuthContext, @ClientIp() ip: string | null) {
    return this.tenants.update(id, dto, auth.userId, ip);
  }

  @Patch('tenants/:id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantStatusDto,
    @CurrentAuth() auth: AuthContext,
    @ClientIp() ip: string | null,
  ) {
    return this.tenants.setStatus(id, dto, auth.userId, ip);
  }

  /** Registers a custom domain for a tenant (PENDING until DNS ownership is verified). */
  @Post('tenants/:id/domains')
  async addDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddDomainDto,
    @CurrentAuth() auth: AuthContext,
    @ClientIp() ip: string | null,
  ) {
    await this.assertTenant(id);
    return this.prisma.withTenant(id, async (tx) => {
      const d = await this.domains.addCustomDomain(tx, id, dto.domain);
      await this.audit.platform(
        { actorId: auth.userId, action: 'domain.add', entityType: 'tenant_domain', entityId: d.id, targetTenantId: id, newValues: { domain: d.domain }, ipAddress: ip },
        tx,
      );
      return d;
    });
  }

  /** Checks the DNS TXT ownership record for a tenant's custom domain. */
  @Post('tenants/:id/domains/:domainId/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async verifyDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('domainId', ParseUUIDPipe) domainId: string,
    @CurrentAuth() auth: AuthContext,
    @ClientIp() ip: string | null,
  ) {
    await this.assertTenant(id);
    const d = await this.domains.verify(id, domainId);
    await this.audit.platform({
      actorId: auth.userId, action: 'domain.verify', entityType: 'tenant_domain', entityId: domainId, targetTenantId: id,
      newValues: { domain: d.domain, verificationStatus: d.verificationStatus }, ipAddress: ip,
    });
    return d;
  }

  /** Enables/disables a verified domain or makes it the tenant's primary domain. */
  @Patch('tenants/:id/domains/:domainId')
  async updateDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('domainId', ParseUUIDPipe) domainId: string,
    @Body() dto: UpdateDomainDto,
    @CurrentAuth() auth: AuthContext,
    @ClientIp() ip: string | null,
  ) {
    await this.assertTenant(id);
    return this.prisma.withTenant(id, async (tx) => {
      const { before, after } = await this.domains.update(tx, domainId, dto);
      await this.audit.platform(
        {
          actorId: auth.userId, action: 'domain.update', entityType: 'tenant_domain', entityId: domainId, targetTenantId: id,
          oldValues: { isActive: before.isActive, isPrimary: before.isPrimary },
          newValues: { isActive: after.isActive, isPrimary: after.isPrimary }, ipAddress: ip,
        },
        tx,
      );
      return after;
    });
  }

  /** Operations hook: record certificate provisioning state for a domain. */
  @Patch('tenants/:id/domains/:domainId/ssl')
  async setSsl(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('domainId', ParseUUIDPipe) domainId: string,
    @Body() dto: UpdateSslStatusDto,
    @CurrentAuth() auth: AuthContext,
    @ClientIp() ip: string | null,
  ) {
    await this.assertTenant(id);
    return this.prisma.withTenant(id, async (tx) => {
      const { before, after } = await this.domains.setSslStatus(tx, domainId, dto.sslStatus);
      await this.audit.platform(
        {
          actorId: auth.userId, action: 'domain.ssl.update', entityType: 'tenant_domain', entityId: domainId, targetTenantId: id,
          oldValues: { sslStatus: before }, newValues: { sslStatus: dto.sslStatus }, ipAddress: ip,
        },
        tx,
      );
      return after;
    });
  }

  @Get('dashboard')
  dashboard() {
    return this.tenants.dashboard();
  }

  private async assertTenant(id: string) {
    if (!(await this.prisma.tenant.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Tenant not found');
  }
}
