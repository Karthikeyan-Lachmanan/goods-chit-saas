import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface ActiveMembership {
  membershipId: string;
  roleId: string;
  roleName: string;
  permissions: Set<string>;
}

@Injectable()
export class MembershipService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Loads the user's ACTIVE membership in a tenant, with its permissions, under
   * that tenant's RLS context. Returns null if there is none.
   */
  async findActive(tenantId: string, userId: string): Promise<ActiveMembership | null> {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const m = await tx.tenantUser.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
        select: {
          id: true,
          status: true,
          role: {
            select: {
              id: true,
              roleName: true,
              permissions: { select: { permission: { select: { permissionKey: true } } } },
            },
          },
        },
      });
      if (!m || m.status !== 'ACTIVE') return null;
      return {
        membershipId: m.id,
        roleId: m.role.id,
        roleName: m.role.roleName,
        permissions: new Set(m.role.permissions.map((rp) => rp.permission.permissionKey)),
      };
    });
  }
}
