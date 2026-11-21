import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService, Tx } from '../../database/prisma.service';
import { DEFAULT_ROLES, PERMISSIONS, PermissionKey } from './permissions.catalog';

@Injectable()
export class RoleProvisioningService implements OnModuleInit {
  private readonly logger = new Logger(RoleProvisioningService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Keeps the global permissions table in sync with the code catalog (insert/update only). */
  async onModuleInit(): Promise<void> {
    for (const [permissionKey, description] of Object.entries(PERMISSIONS)) {
      await this.prisma.permission.upsert({
        where: { permissionKey },
        create: { permissionKey, description },
        update: { description },
      });
    }
    this.logger.log(`Permission catalog synced (${Object.keys(PERMISSIONS).length} keys)`);
  }

  async permissionIds(keys: PermissionKey[], db: Pick<Tx, 'permission'> = this.prisma): Promise<string[]> {
    if (keys.length === 0) return [];
    const rows = await db.permission.findMany({ where: { permissionKey: { in: keys } }, select: { id: true } });
    if (rows.length !== new Set(keys).size) throw new Error('Permission catalog is out of sync');
    return rows.map((r) => r.id);
  }

  /** Creates the default system roles inside the tenant transaction. Returns role ids by name. */
  async provisionDefaultRoles(tx: Tx, tenantId: string): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const def of DEFAULT_ROLES) {
      const role = await tx.role.create({
        data: { tenantId, roleName: def.name, description: def.description, isSystem: true },
        select: { id: true },
      });
      const permissionIds = await this.permissionIds(def.permissions, tx);
      await tx.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ tenantId, roleId: role.id, permissionId })),
      });
      ids.set(def.name, role.id);
    }
    return ids;
  }
}
