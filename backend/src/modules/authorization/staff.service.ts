import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { PasswordService } from '../authentication/password.service';
import { CreateRoleDto, CreateStaffDto, SetRolePermissionsDto, UpdateStaffDto } from './dto/staff.dto';
import { isPermissionKey, PermissionKey, PERMISSIONS, TENANT_ADMIN_ROLE } from './permissions.catalog';
import { RoleProvisioningService } from './role-provisioning.service';

/**
 * Staff, role and permission management for the current tenant.
 * Anti-escalation: an actor can only grant permissions they hold themselves,
 * and the last active Tenant Admin cannot be demoted or suspended.
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleProvisioningService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  listPermissions() {
    return Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description }));
  }

  listRoles(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const roles = await tx.role.findMany({
        orderBy: { roleName: 'asc' },
        select: {
          id: true, roleName: true, description: true, isSystem: true,
          permissions: { select: { permission: { select: { permissionKey: true } } } },
          _count: { select: { members: true } },
        },
      });
      return roles.map(({ permissions, _count, ...r }) => ({
        ...r,
        memberCount: _count.members,
        permissions: permissions.map((p) => p.permission.permissionKey).sort(),
      }));
    });
  }

  async createRole(auth: AuthContext, dto: CreateRoleDto, ip: string | null) {
    const keys = this.validateGrantable(auth, dto.permissions);
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const role = await tx.role.create({
        data: { tenantId, roleName: dto.roleName.trim(), description: dto.description ?? null },
        select: { id: true, roleName: true },
      });
      const ids = await this.roles.permissionIds(keys, tx);
      await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ tenantId, roleId: role.id, permissionId })) });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'role.create', entityType: 'role', entityId: role.id,
        newValues: { roleName: role.roleName, permissions: keys }, ipAddress: ip,
      });
      return { ...role, permissions: keys };
    });
  }

  async setRolePermissions(auth: AuthContext, roleId: string, dto: SetRolePermissionsDto, ip: string | null) {
    const keys = this.validateGrantable(auth, dto.permissions);
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const role = await tx.role.findUnique({
        where: { id: roleId },
        select: { id: true, roleName: true, isSystem: true, permissions: { select: { permission: { select: { permissionKey: true } } } } },
      });
      if (!role) throw new NotFoundException('Role not found');
      if (role.isSystem && role.roleName === TENANT_ADMIN_ROLE) {
        throw new ForbiddenException('The Tenant Admin role always has every permission');
      }
      const previous = role.permissions.map((p) => p.permission.permissionKey).sort();
      // Removing permissions the actor does not hold would also be a privilege change they are not entitled to.
      const removed = previous.filter((k) => !keys.includes(k as PermissionKey));
      const notHeld = removed.filter((k) => !auth.permissions.has(k));
      if (notHeld.length) throw new ForbiddenException(`Cannot revoke permissions you do not hold: ${notHeld.join(', ')}`);

      await tx.rolePermission.deleteMany({ where: { roleId } });
      const ids = await this.roles.permissionIds(keys, tx);
      await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ tenantId, roleId, permissionId })) });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'role.permissions.update', entityType: 'role', entityId: roleId,
        oldValues: { permissions: previous }, newValues: { permissions: [...keys].sort() }, ipAddress: ip,
      });
      return { id: roleId, roleName: role.roleName, permissions: [...keys].sort() };
    });
  }

  listStaff(tenantId: string) {
    return this.prisma.withTenant(tenantId, (tx) =>
      tx.tenantUser.findMany({
        orderBy: { createdAt: 'asc' },
        select: {
          id: true, status: true, createdAt: true,
          user: { select: { id: true, name: true, email: true } },
          role: { select: { id: true, roleName: true } },
        },
      }),
    );
  }

  async addStaff(auth: AuthContext, dto: CreateStaffDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    const email = dto.email.trim().toLowerCase();
    let user = await this.prisma.platformUser.findUnique({ where: { email }, select: { id: true } });
    if (!user) {
      if (!dto.password) throw new BadRequestException('password is required for a new account');
      user = await this.prisma.platformUser.create({
        data: { name: dto.name.trim(), email, passwordHash: await this.passwords.hash(dto.password) },
        select: { id: true },
      });
    }
    const userId = user.id;
    return this.prisma.withTenant(tenantId, async (tx) => {
      await this.assertRoleGrantable(tx, auth, dto.roleId);
      const existing = await tx.tenantUser.findUnique({ where: { tenantId_userId: { tenantId, userId } } });
      if (existing) throw new ConflictException('This user is already a staff member of this tenant');
      const membership = await tx.tenantUser.create({
        data: { tenantId, userId, roleId: dto.roleId },
        select: { id: true, status: true, role: { select: { id: true, roleName: true } } },
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'staff.add', entityType: 'tenant_user', entityId: membership.id,
        newValues: { userId, email, roleId: dto.roleId }, ipAddress: ip,
      });
      return { ...membership, user: { id: userId, email } };
    });
  }

  async updateStaff(auth: AuthContext, membershipId: string, dto: UpdateStaffDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const m = await tx.tenantUser.findUnique({
        where: { id: membershipId },
        select: { id: true, userId: true, roleId: true, status: true, role: { select: { roleName: true, isSystem: true } } },
      });
      if (!m) throw new NotFoundException('Staff member not found');
      if (dto.roleId) await this.assertRoleGrantable(tx, auth, dto.roleId);
      // Changing the role of someone who holds permissions the actor lacks is also escalation-adjacent.
      await this.assertRoleGrantable(tx, auth, m.roleId);

      const isAdmin = m.role.isSystem && m.role.roleName === TENANT_ADMIN_ROLE;
      const losingAdmin = isAdmin && ((dto.roleId && dto.roleId !== m.roleId) || (dto.status && dto.status !== 'ACTIVE'));
      if (losingAdmin && m.status === 'ACTIVE') {
        const activeAdmins = await tx.tenantUser.count({
          where: { status: 'ACTIVE', role: { isSystem: true, roleName: TENANT_ADMIN_ROLE } },
        });
        if (activeAdmins <= 1) throw new ConflictException('A tenant must keep at least one active Tenant Admin');
      }

      const updated = await tx.tenantUser.update({
        where: { id: membershipId },
        data: { roleId: dto.roleId, status: dto.status },
        select: { id: true, status: true, role: { select: { id: true, roleName: true } } },
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'staff.update', entityType: 'tenant_user', entityId: membershipId,
        oldValues: { roleId: m.roleId, status: m.status }, newValues: { roleId: updated.role.id, status: updated.status }, ipAddress: ip,
      });
      return updated;
    });
  }

  private validateGrantable(auth: AuthContext, requested: string[]): PermissionKey[] {
    const unknown = requested.filter((k) => !isPermissionKey(k));
    if (unknown.length) throw new BadRequestException(`Unknown permissions: ${unknown.join(', ')}`);
    const notHeld = requested.filter((k) => !auth.permissions.has(k));
    if (notHeld.length) throw new ForbiddenException(`Cannot grant permissions you do not hold: ${notHeld.join(', ')}`);
    return requested as PermissionKey[];
  }

  private async assertRoleGrantable(tx: Tx, auth: AuthContext, roleId: string) {
    const role = await tx.role.findUnique({
      where: { id: roleId },
      select: { permissions: { select: { permission: { select: { permissionKey: true } } } } },
    });
    if (!role) throw new NotFoundException('Role not found'); // also the result for another tenant's role (RLS)
    const notHeld = role.permissions.map((p) => p.permission.permissionKey).filter((k) => !auth.permissions.has(k));
    if (notHeld.length) throw new ForbiddenException('Cannot assign a role with permissions you do not hold');
  }
}
