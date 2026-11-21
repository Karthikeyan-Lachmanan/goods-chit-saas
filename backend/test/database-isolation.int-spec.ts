import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../src/database/prisma.service';
import { createHarness, Harness, platformToken, provisionTenant, TestTenant } from './helpers/harness';
import { TEST_APP_DB_URL } from './setup/env';

/**
 * Database-level tenant isolation (spec 15). These tests talk to PostgreSQL as
 * chit_app (the runtime role) and deliberately skip the application layer.
 */
describe('database tenant isolation', () => {
  let h: Harness;
  let db: PrismaService;
  let a: TestTenant;
  let b: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    db = h.app.get(PrismaService);
    const sa = await platformToken(h);
    a = await provisionTenant(h, sa);
    b = await provisionTenant(h, sa);
  });
  afterAll(() => h.close());

  it('every table with a tenant_id column has RLS enabled, forced and a policy', async () => {
    const rows = await h.owner.$queryRaw<{ table: string; rls: boolean; forced: boolean; policies: bigint }[]>`
      SELECT c.relname AS table, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
             (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE c.relkind = 'r'
        AND EXISTS (SELECT 1 FROM information_schema.columns col
                    WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenant_id')`;
    expect(rows.length).toBeGreaterThanOrEqual(6);
    const unprotected = rows.filter((r) => !r.rls || !r.forced || Number(r.policies) === 0).map((r) => r.table);
    expect(unprotected).toEqual([]);
  });

  it('the runtime role is not a superuser and cannot bypass RLS', async () => {
    const [role] = await db.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('without a tenant context no tenant-owned rows are visible', async () => {
    expect(await db.role.count()).toBe(0);
    expect(await db.tenantUser.count()).toBe(0);
    expect(await db.tenantSettings.count()).toBe(0);
    expect(await db.tenantDomain.count()).toBe(0);
    expect(await db.auditLog.count()).toBe(0);
  });

  it('a tenant context only sees its own rows', async () => {
    const roles = await db.withTenant(a.id, (tx) => tx.role.findMany({ select: { tenantId: true } }));
    expect(roles.length).toBeGreaterThan(0);
    expect(new Set(roles.map((r) => r.tenantId))).toEqual(new Set([a.id]));
    const bByIdFromA = await db.withTenant(a.id, (tx) => tx.tenantSettings.findUnique({ where: { tenantId: b.id } }));
    expect(bByIdFromA).toBeNull();
  });

  it("cannot insert a row for another tenant (WITH CHECK)", async () => {
    await expect(
      db.withTenant(a.id, (tx) => tx.role.create({ data: { tenantId: b.id, roleName: 'Injected' } })),
    ).rejects.toThrow(/row-level security/i);
  });

  it("cannot update or delete another tenant's rows", async () => {
    const bRole = await db.withTenant(b.id, (tx) => tx.role.findFirstOrThrow({ select: { id: true } }));
    const upd = await db.withTenant(a.id, (tx) => tx.role.updateMany({ where: { id: bRole.id }, data: { description: 'hacked' } }));
    const del = await db.withTenant(a.id, (tx) => tx.rolePermission.deleteMany({ where: { roleId: bRole.id } }));
    expect(upd.count).toBe(0);
    expect(del.count).toBe(0);
  });

  it('cannot move a row to another tenant', async () => {
    const aRole = await db.withTenant(a.id, (tx) => tx.role.findFirstOrThrow({ where: { isSystem: true }, select: { id: true } }));
    await expect(
      db.withTenant(a.id, (tx) => tx.role.update({ where: { id: aRole.id }, data: { tenantId: b.id } })),
    ).rejects.toThrow();
  });

  it('composite foreign keys reject cross-tenant references even when RLS is bypassed', async () => {
    // Owner bypasses RLS: only the (tenant_id, role_id) composite FK stands in the way.
    const bRole = await h.owner.role.findFirstOrThrow({ where: { tenantId: b.id } });
    // A user with no membership in A yet, so only the FK can reject the row.
    const aUser = await h.owner.platformUser.create({
      data: { name: 'FK probe', email: `fk-probe-${Date.now()}@test.local`, passwordHash: 'x' },
    });
    await expect(
      h.owner.$executeRaw`INSERT INTO tenant_users (tenant_id, user_id, role_id, updated_at)
                          VALUES (${a.id}::uuid, ${aUser.id}::uuid, ${bRole.id}::uuid, now())`,
    ).rejects.toThrow(/foreign key/i);
    const perm = await h.owner.permission.findFirstOrThrow();
    const emptyBRole = await h.owner.role.create({ data: { tenantId: b.id, roleName: `fk-probe-${Date.now()}` } });
    await expect(
      h.owner.$executeRaw`INSERT INTO role_permissions (tenant_id, role_id, permission_id)
                          VALUES (${a.id}::uuid, ${emptyBRole.id}::uuid, ${perm.id}::uuid)`,
    ).rejects.toThrow(/foreign key/i);
  });

  it('tenant context does not leak across pooled connections', async () => {
    // One physical connection: every query reuses the connection the previous transaction used.
    const pooled = new PrismaClient({ datasources: { db: { url: `${TEST_APP_DB_URL}&connection_limit=1` } } });
    try {
      await pooled.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${a.id}, true)`;
        expect(await tx.role.count()).toBeGreaterThan(0);
      });
      const [{ ctx }] = await pooled.$queryRaw<{ ctx: string | null }[]>`SELECT current_setting('app.tenant_id', true) AS ctx`;
      expect(ctx ?? '').toBe('');
      expect(await pooled.role.count()).toBe(0);

      // Rolled-back transactions must not leak either.
      await expect(
        pooled.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.tenant_id', ${b.id}, true)`;
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(await pooled.role.count()).toBe(0);
    } finally {
      await pooled.$disconnect();
    }
  });

  it('concurrent tenant transactions stay isolated', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => {
        const t = i % 2 === 0 ? a : b;
        return db.withTenant(t.id, async (tx) => ({
          expected: t.id,
          seen: [...new Set((await tx.role.findMany({ select: { tenantId: true } })).map((r) => r.tenantId))],
        }));
      }),
    );
    for (const r of results) expect(r.seen).toEqual([r.expected]);
  });

  it('audit logs are append-only for the runtime role', async () => {
    await expect(db.withTenant(a.id, (tx) => tx.auditLog.updateMany({ data: { action: 'tampered' } }))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(db.withTenant(a.id, (tx) => tx.auditLog.deleteMany({}))).rejects.toThrow(/permission denied/i);
    await expect(db.platformAuditLog.deleteMany({})).rejects.toThrow(/permission denied/i);
  });

  it('withTenant refuses a non-UUID tenant id', async () => {
    await expect(db.withTenant("x'; DROP TABLE roles; --", async () => 1)).rejects.toThrow(/UUID/);
  });
});
