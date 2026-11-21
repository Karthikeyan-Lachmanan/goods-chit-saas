import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isValidSlug, platformSubdomain } from '../../common/utils/hostname';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { PasswordService } from '../authentication/password.service';
import { TENANT_ADMIN_ROLE } from '../authorization/permissions.catalog';
import { RoleProvisioningService } from '../authorization/role-provisioning.service';
import { DomainService } from '../domains/domain.service';
import { CreateTenantDto, ListTenantsQuery, UpdateTenantDto, UpdateTenantStatusDto } from './dto/tenant.dto';

const TENANT_SELECT = {
  id: true, tenantName: true, tenantSlug: true, status: true, contactEmail: true, contactPhone: true,
  createdAt: true, updatedAt: true,
} as const;

/**
 * Super Admin tenant management. Super admins manage tenant *configuration*;
 * they do not get general access to tenant business data (spec 2.2).
 */
@Injectable()
export class PlatformTenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly roles: RoleProvisioningService,
    private readonly domains: DomainService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Onboards a tenant in a single transaction: tenant, verified platform
   * subdomain, default settings (email verification ON), default roles and the
   * initial Tenant Admin membership. Tenant-owned rows are written under the
   * new tenant's RLS context - this is the explicit provisioning path.
   */
  async create(dto: CreateTenantDto, actorId: string, ip: string | null) {
    const slug = dto.tenantSlug.toLowerCase();
    if (!isValidSlug(slug)) throw new BadRequestException('This tenant slug is reserved or invalid');
    const adminEmail = dto.admin.email.trim().toLowerCase();
    const existingAdmin = await this.prisma.platformUser.findUnique({ where: { email: adminEmail }, select: { id: true } });
    if (!existingAdmin && !dto.admin.password) {
      throw new BadRequestException('admin.password is required for a new account');
    }
    const passwordHash = existingAdmin ? null : await this.passwords.hash(dto.admin.password!);
    const subdomain = platformSubdomain(slug, this.config.platformRootDomain);

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: { tenantName: dto.tenantName.trim(), tenantSlug: slug, contactEmail: dto.contactEmail, contactPhone: dto.contactPhone },
          select: TENANT_SELECT,
        });
        const adminId =
          existingAdmin?.id ??
          (await tx.platformUser.create({ data: { name: dto.admin.name.trim(), email: adminEmail, passwordHash: passwordHash! }, select: { id: true } })).id;

        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
        const [{ taken }] = await tx.$queryRaw<{ taken: boolean }[]>`SELECT domain_is_taken(${subdomain}) AS taken`;
        if (taken) throw new ConflictException('The platform subdomain for this slug is already in use');
        await tx.tenantDomain.create({
          data: {
            tenantId: tenant.id, domain: subdomain, domainType: 'PLATFORM_SUBDOMAIN', isPrimary: true,
            verificationStatus: 'VERIFIED', verifiedAt: new Date(), isActive: true,
            // Platform subdomains are covered by the platform's wildcard certificate.
            sslStatus: 'ACTIVE',
          },
        });
        await tx.tenantSettings.create({ data: { tenantId: tenant.id } }); // schema defaults: email verification enabled
        const roleIds = await this.roles.provisionDefaultRoles(tx, tenant.id);
        await tx.tenantUser.create({ data: { tenantId: tenant.id, userId: adminId, roleId: roleIds.get(TENANT_ADMIN_ROLE)! } });
        await this.audit.tenant(tx, tenant.id, {
          actorId, action: 'tenant.provisioned', entityType: 'tenant', entityId: tenant.id,
          newValues: { slug, adminUserId: adminId }, ipAddress: ip,
        });
        await this.audit.platform(
          {
            actorId, action: 'tenant.create', entityType: 'tenant', entityId: tenant.id, targetTenantId: tenant.id,
            newValues: { tenantName: tenant.tenantName, slug, subdomain, adminEmail }, ipAddress: ip,
          },
          tx,
        );
        return { ...tenant, primaryDomain: subdomain, adminUserId: adminId };
      });
      return result;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('A tenant with this slug already exists');
      }
      throw e;
    }
  }

  async list(q: ListTenantsQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const where: Prisma.TenantWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? { OR: [{ tenantName: { contains: q.search, mode: 'insensitive' } }, { tenantSlug: { contains: q.search.toLowerCase() } }] }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.tenant.count({ where }),
      this.prisma.tenant.findMany({ where, select: TENANT_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { items, page, pageSize, total };
  }

  async get(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id }, select: TENANT_SELECT });
    if (!tenant) throw new NotFoundException('Tenant not found');
    const domains = await this.domains.list(id);
    const [usage] = await this.prisma.$queryRaw<{ active_members: bigint; total_members: bigint }[]>`
      SELECT active_members, total_members FROM platform_tenant_usage() WHERE tenant_id = ${id}::uuid`;
    return {
      ...tenant,
      domains,
      usage: { activeMembers: Number(usage?.active_members ?? 0), totalMembers: Number(usage?.total_members ?? 0) },
    };
  }

  async update(id: string, dto: UpdateTenantDto, actorId: string, ip: string | null) {
    const before = await this.prisma.tenant.findUnique({ where: { id }, select: TENANT_SELECT });
    if (!before) throw new NotFoundException('Tenant not found');
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.tenant.update({ where: { id }, data: dto, select: TENANT_SELECT });
      await this.audit.platform(
        { actorId, action: 'tenant.update', entityType: 'tenant', entityId: id, targetTenantId: id, oldValues: before, newValues: after, ipAddress: ip },
        tx,
      );
      return after;
    });
  }

  /** Suspending/deactivating a tenant immediately revokes every session bound to it. */
  async setStatus(id: string, dto: UpdateTenantStatusDto, actorId: string, ip: string | null) {
    const before = await this.prisma.tenant.findUnique({ where: { id }, select: { status: true } });
    if (!before) throw new NotFoundException('Tenant not found');
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.tenant.update({ where: { id }, data: { status: dto.status }, select: TENANT_SELECT });
      if (dto.status !== 'ACTIVE') {
        await tx.authSession.updateMany({
          where: { boundTenantId: id, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'tenant_status' },
        });
      }
      await this.audit.platform(
        {
          actorId, action: 'tenant.status.update', entityType: 'tenant', entityId: id, targetTenantId: id,
          oldValues: { status: before.status }, newValues: { status: dto.status, reason: dto.reason }, ipAddress: ip,
        },
        tx,
      );
      return after;
    });
  }

  async dashboard() {
    const [byStatus, usage, superAdmins] = await Promise.all([
      this.prisma.tenant.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ active_members: bigint; domains: bigint }[]>`SELECT active_members, domains FROM platform_tenant_usage()`,
      this.prisma.platformUser.count({ where: { platformRole: 'SUPER_ADMIN', status: 'ACTIVE' } }),
    ]);
    const tenants = { total: 0, ACTIVE: 0, SUSPENDED: 0, DEACTIVATED: 0 } as Record<string, number>;
    for (const row of byStatus) {
      tenants[row.status] = row._count._all;
      tenants.total += row._count._all;
    }
    return {
      tenants,
      activeTenantMembers: usage.reduce((s, r) => s + Number(r.active_members), 0),
      domains: usage.reduce((s, r) => s + Number(r.domains), 0),
      superAdmins,
    };
  }
}
