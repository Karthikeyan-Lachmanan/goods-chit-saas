import {
  addStaff,
  API,
  createHarness,
  Harness,
  login,
  PLATFORM_HOST,
  platformToken,
  provisionTenant,
  TestTenant,
} from './helpers/harness';

/** Application-level tenant isolation and RBAC (spec 24.1, 5.3). */
describe('tenant isolation through the API', () => {
  let h: Harness;
  let sa: string;
  let a: TestTenant;
  let b: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    sa = await platformToken(h);
    a = await provisionTenant(h, sa);
    b = await provisionTenant(h, sa);
  });
  afterAll(() => h.close());

  const get = (host: string, path: string, token?: string) => {
    const r = h.http().get(`${API}${path}`).set('Host', host);
    return token ? r.auth(token, { type: 'bearer' }) : r;
  };

  it('rejects unknown hosts', async () => {
    const r = await get('unknown.example.com', '/public/tenant');
    expect(r.status).toBe(404);
  });

  it('serves the health check on any host (load balancers probe by IP)', async () => {
    expect((await get('unknown.example.com', '/health')).status).toBe(200);
    expect((await get('10.0.0.5', '/health')).status).toBe(200);
  });

  it('resolves the tenant from the hostname', async () => {
    expect((await get(a.host, '/public/tenant')).body.slug).toBe(a.slug);
    expect((await get(b.host, '/public/tenant')).body.slug).toBe(b.slug);
  });

  it("a tenant A token is rejected on tenant B's host", async () => {
    const r = await get(b.host, '/tenant/settings', a.adminToken);
    expect(r.status).toBe(401);
  });

  it('a tenant A token is rejected when the central portal selects tenant B', async () => {
    const r = await get(PLATFORM_HOST, '/tenant/settings', a.adminToken).set('X-Tenant-Slug', b.slug);
    expect(r.status).toBe(401);
  });

  it('the central portal can select a tenant by slug, but membership is still enforced', async () => {
    const ok = await get(PLATFORM_HOST, '/tenant/settings', a.adminToken).set('X-Tenant-Slug', a.slug);
    expect(ok.status).toBe(200);
    // A's admin is not a member of B: login on the central portal for B fails.
    const denied = await login(h, PLATFORM_HOST, a.adminEmail, a.adminPassword, { 'X-Tenant-Slug': b.slug });
    expect(denied.status).toBe(401);
  });

  it("A's admin cannot log in on B's host", async () => {
    expect((await login(h, b.host, a.adminEmail, a.adminPassword)).status).toBe(401);
  });

  it('lists only own roles and staff', async () => {
    const roles = await get(a.host, '/tenant/roles', a.adminToken);
    const staff = await get(a.host, '/tenant/staff', a.adminToken);
    const bRoleIds = (await h.owner.role.findMany({ where: { tenantId: b.id } })).map((r) => r.id);
    expect(roles.body.map((r: { id: string }) => r.id).some((id: string) => bRoleIds.includes(id))).toBe(false);
    expect(staff.body.every((m: { user: { email: string } }) => m.user.email !== b.adminEmail)).toBe(true);
  });

  it("cannot assign tenant B's role to a tenant A staff member", async () => {
    const bRole = await h.owner.role.findFirstOrThrow({ where: { tenantId: b.id } });
    const r = await h
      .http()
      .post(`${API}/tenant/staff`)
      .set('Host', a.host)
      .auth(a.adminToken, { type: 'bearer' })
      .send({ name: 'X', email: 'x@cross.test', password: 'CrossTenant!234', roleId: bRole.id });
    expect(r.status).toBe(404);
  });

  it("cannot modify tenant B's staff membership or role by id", async () => {
    const bMembership = await h.owner.tenantUser.findFirstOrThrow({ where: { tenantId: b.id } });
    const bRole = await h.owner.role.findFirstOrThrow({ where: { tenantId: b.id, roleName: 'Staff' } });
    const r1 = await h
      .http()
      .patch(`${API}/tenant/staff/${bMembership.id}`)
      .set('Host', a.host)
      .auth(a.adminToken, { type: 'bearer' })
      .send({ status: 'SUSPENDED' });
    const r2 = await h
      .http()
      .put(`${API}/tenant/roles/${bRole.id}/permissions`)
      .set('Host', a.host)
      .auth(a.adminToken, { type: 'bearer' })
      .send({ permissions: [] });
    expect(r1.status).toBe(404);
    expect(r2.status).toBe(404);
    expect((await h.owner.tenantUser.findUniqueOrThrow({ where: { id: bMembership.id } })).status).toBe('ACTIVE');
  });

  it("changing A's settings does not touch B's settings", async () => {
    const r = await h
      .http()
      .patch(`${API}/tenant/settings`)
      .set('Host', a.host)
      .auth(a.adminToken, { type: 'bearer' })
      .send({ requireEmailVerification: false });
    expect(r.status).toBe(200);
    expect(r.body.requireEmailVerification).toBe(false);
    const bSettings = await get(b.host, '/tenant/settings', b.adminToken);
    expect(bSettings.body.requireEmailVerification).toBe(true);
  });

  it('platform tokens cannot read tenant resources and tenant tokens cannot use platform APIs', async () => {
    expect((await get(a.host, '/tenant/settings', sa)).status).toBe(403);
    expect((await get(PLATFORM_HOST, '/platform/tenants', a.adminToken)).status).toBe(403);
  });

  describe('RBAC', () => {
    it('new tenants have email verification enabled by default and settings changes are audited', async () => {
      const c = await provisionTenant(h, sa);
      const s = await get(c.host, '/tenant/settings', c.adminToken);
      expect(s.body).toMatchObject({ requireEmailVerification: true, requireCustomerApproval: false });
      await h
        .http()
        .patch(`${API}/tenant/settings`)
        .set('Host', c.host)
        .auth(c.adminToken, { type: 'bearer' })
        .send({ requireEmailVerification: false });
      const audit = await h.owner.auditLog.findFirst({ where: { tenantId: c.id, action: 'tenant.settings.update' } });
      expect(audit?.oldValues).toMatchObject({ requireEmailVerification: true });
      expect(audit?.newValues).toMatchObject({ requireEmailVerification: false });
    });

    it('staff cannot change settings or staff', async () => {
      const ro = await addStaff(h, a, 'Staff');
      expect((await get(a.host, '/tenant/settings', ro.token)).status).toBe(403); // lacks tenant.settings.view
      const patch = await h
        .http()
        .patch(`${API}/tenant/settings`)
        .set('Host', a.host)
        .auth(ro.token, { type: 'bearer' })
        .send({ requireEmailVerification: true });
      expect(patch.status).toBe(403);
    });

    it('permission changes apply immediately to existing tokens', async () => {
      const acc = await addStaff(h, a, 'Staff');
      expect((await get(a.host, '/tenant/roles', acc.token)).status).toBe(403);
      const res = await h
        .http()
        .put(`${API}/tenant/roles/${acc.roleId}/permissions`)
        .set('Host', a.host)
        .auth(a.adminToken, { type: 'bearer' })
        .send({ permissions: ['staff.view', 'payment.view'] });
      expect(res.status).toBe(200);
      expect((await get(a.host, '/tenant/roles', acc.token)).status).toBe(200);
    });

    it('suspended staff lose access immediately', async () => {
      const cs = await addStaff(h, a, 'Staff');
      expect((await get(a.host, '/auth/me', cs.token)).status).toBe(200);
      await h
        .http()
        .patch(`${API}/tenant/staff/${cs.membershipId}`)
        .set('Host', a.host)
        .auth(a.adminToken, { type: 'bearer' })
        .send({ status: 'SUSPENDED' });
      expect((await get(a.host, '/auth/me', cs.token)).status).toBe(403);
    });

    it('a staff manager cannot grant permissions they do not hold', async () => {
      const created = await h
        .http()
        .post(`${API}/tenant/roles`)
        .set('Host', a.host)
        .auth(a.adminToken, { type: 'bearer' })
        .send({ roleName: 'Staff Manager', permissions: ['staff.view', 'staff.manage'] });
      expect(created.status).toBe(201);
      const mgr = await addStaff(h, a, 'Staff Manager');
      const escalate = await h
        .http()
        .post(`${API}/tenant/roles`)
        .set('Host', a.host)
        .auth(mgr.token, { type: 'bearer' })
        .send({ roleName: 'Escalated', permissions: ['payment.verify'] });
      expect(escalate.status).toBe(403);
      const adminRole = await h.owner.role.findFirstOrThrow({ where: { tenantId: a.id, roleName: 'Tenant Admin' } });
      const selfPromote = await h
        .http()
        .patch(`${API}/tenant/staff/${mgr.membershipId}`)
        .set('Host', a.host)
        .auth(mgr.token, { type: 'bearer' })
        .send({ roleId: adminRole.id });
      expect(selfPromote.status).toBe(403);
    });

    it('the last active Tenant Admin cannot be suspended', async () => {
      const c = await provisionTenant(h, sa);
      const [admin] = (await get(c.host, '/tenant/staff', c.adminToken)).body;
      const r = await h
        .http()
        .patch(`${API}/tenant/staff/${admin.id}`)
        .set('Host', c.host)
        .auth(c.adminToken, { type: 'bearer' })
        .send({ status: 'SUSPENDED' });
      expect(r.status).toBe(409);
    });

    it('the Tenant Admin role cannot be stripped of permissions', async () => {
      const adminRole = await h.owner.role.findFirstOrThrow({ where: { tenantId: a.id, roleName: 'Tenant Admin' } });
      const r = await h
        .http()
        .put(`${API}/tenant/roles/${adminRole.id}/permissions`)
        .set('Host', a.host)
        .auth(a.adminToken, { type: 'bearer' })
        .send({ permissions: [] });
      expect(r.status).toBe(403);
    });
  });
});
