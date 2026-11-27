/**
 * Copies one tenant's setup from a source database (e.g. Neon prod) into the
 * DATABASE_URL database (local): tenant, domains, settings, logo, roles +
 * permissions, staff users + memberships. Same IDs; re-running updates in place.
 * Customers, plans, subscriptions and payments are NOT copied.
 *
 * Usage (PowerShell, from backend/):
 *   $env:SOURCE_DATABASE_URL = "<neon connection string>"
 *   $env:TENANT_SLUG = "<slug>"     # omit to list the source's tenants
 *   npm run pull:tenant
 *   Remove-Item Env:SOURCE_DATABASE_URL, Env:TENANT_SLUG
 */
import '../src/load-env';
import { Prisma, PrismaClient } from '@prisma/client';

type Tx = Prisma.TransactionClient;
const inTenant = <T>(db: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>) =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  }, { timeout: 60000 });

async function main() {
  const srcUrl = process.env.SOURCE_DATABASE_URL;
  if (!srcUrl) throw new Error('Set SOURCE_DATABASE_URL');
  if (srcUrl === process.env.DATABASE_URL) throw new Error('Source and target are the same database');
  const src = new PrismaClient({ datasourceUrl: srcUrl });
  const dst = new PrismaClient();
  try {
    const slug = process.env.TENANT_SLUG?.trim();
    const tenant = slug ? await src.tenant.findUnique({ where: { tenantSlug: slug } }) : null;
    if (!tenant) {
      const all = await src.tenant.findMany({ select: { tenantSlug: true, tenantName: true } });
      throw new Error(`${slug ? `No tenant "${slug}" in source` : 'Set TENANT_SLUG'}. Source tenants: ${JSON.stringify(all)}`);
    }
    const domains = await src.tenantDomain.findMany({ where: { tenantId: tenant.id } });
    // Always filter by tenantId explicitly: the source login may bypass RLS (Neon's owner role does).
    const where = { tenantId: tenant.id };
    const data = await inTenant(src, tenant.id, async (tx) => ({
      settings: await tx.tenantSettings.findUnique({ where }),
      logo: await tx.tenantLogo.findUnique({ where }),
      roles: await tx.role.findMany({ where }),
      rolePerms: await tx.rolePermission.findMany({ where, include: { permission: { select: { permissionKey: true } } } }),
      members: await tx.tenantUser.findMany({ where, include: { user: true } }),
    }));
    const foreign = [...data.roles, ...data.rolePerms, ...data.members].filter((r) => r.tenantId !== tenant.id);
    if (foreign.length) throw new Error('Source returned rows of another tenant; aborting');
    console.log(`Source: ${tenant.tenantName} (${tenant.tenantSlug}) - ${domains.length} domain(s), ${data.roles.length} role(s), ${data.members.length} staff`);

    // A different local tenant must not already own this slug.
    const clash = await dst.tenant.findUnique({ where: { tenantSlug: tenant.tenantSlug } });
    if (clash && clash.id !== tenant.id) throw new Error(`Local tenant ${clash.id} already uses slug "${tenant.tenantSlug}"`);

    const { id, ...t } = tenant;
    await dst.tenant.upsert({ where: { id }, create: tenant, update: t });
    await inTenant(dst, tenant.id, async (tx) => {
      for (const d of domains) {
        const { id: _did, ...rest } = d;
        await tx.tenantDomain.upsert({ where: { domain: d.domain }, create: d, update: rest });
      }
    });

    // Staff accounts are platform-level: match local users by email.
    const userIdMap = new Map<string, string>();
    for (const m of data.members) {
      const { id: uid, ...u } = m.user;
      const local = await dst.platformUser.findUnique({ where: { email: u.email } });
      if (local) {
        await dst.platformUser.update({ where: { id: local.id }, data: { name: u.name, passwordHash: u.passwordHash, status: u.status } });
        userIdMap.set(uid, local.id);
      } else {
        await dst.platformUser.create({ data: { id: uid, ...u, failedLoginCount: 0, lockedUntil: null } });
        userIdMap.set(uid, uid);
      }
    }

    const localPerms = new Map((await dst.permission.findMany()).map((p) => [p.permissionKey, p.id]));
    await inTenant(dst, tenant.id, async (tx) => {
      if (data.settings) {
        const { id: sid, tenantId, ...s } = data.settings;
        const v = { ...s, settingsJson: s.settingsJson as Prisma.InputJsonValue };
        await tx.tenantSettings.upsert({ where: { tenantId }, create: { id: sid, tenantId, ...v }, update: v });
      }
      if (data.logo) {
        const { tenantId, ...l } = data.logo;
        await tx.tenantLogo.upsert({ where: { tenantId }, create: data.logo, update: l });
      }
      for (const r of data.roles) {
        const { id: rid, ...rest } = r;
        await tx.role.upsert({ where: { id: rid }, create: r, update: rest });
      }
      await tx.rolePermission.deleteMany({ where: { tenantId: tenant.id } });
      const missing = new Set<string>();
      const rp = data.rolePerms.flatMap((x) => {
        const pid = localPerms.get(x.permission.permissionKey);
        if (!pid) { missing.add(x.permission.permissionKey); return []; }
        return [{ tenantId: tenant.id, roleId: x.roleId, permissionId: pid }];
      });
      if (rp.length) await tx.rolePermission.createMany({ data: rp, skipDuplicates: true });
      if (missing.size) console.warn(`Permissions not in local DB (run migrations/seed?): ${[...missing].join(', ')}`);
      for (const m of data.members) {
        const userId = userIdMap.get(m.userId)!;
        await tx.tenantUser.upsert({
          where: { tenantId_userId: { tenantId: tenant.id, userId } },
          create: { id: m.id, tenantId: tenant.id, userId, roleId: m.roleId, status: m.status, createdAt: m.createdAt },
          update: { roleId: m.roleId, status: m.status },
        });
      }
    });
    console.log(`Copied into local DB. Staff: ${data.members.map((m) => m.user.email).join(', ') || '(none)'}`);
  } finally {
    await src.$disconnect();
    await dst.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
