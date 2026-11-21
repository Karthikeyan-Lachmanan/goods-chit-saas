import { API, createHarness, fakeDns, Harness, login, PLATFORM_HOST, platformToken, provisionTenant, TestTenant, uniq } from './helpers/harness';

/** Domains are managed by the Super Admin; tenants have read-only visibility. */
describe('tenant domains', () => {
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

  const platform = (method: 'get' | 'post' | 'patch', path: string) =>
    h.http()[method](`${API}/platform${path}`).set('Host', PLATFORM_HOST).auth(sa, { type: 'bearer' });

  it('provisioning creates a verified, active, primary platform subdomain visible read-only to the tenant', async () => {
    const r = await h.http().get(`${API}/tenant/domains`).set('Host', a.host).auth(a.adminToken, { type: 'bearer' });
    expect(r.body).toEqual([
      expect.objectContaining({ domain: a.host, domainType: 'PLATFORM_SUBDOMAIN', isPrimary: true, isActive: true, verificationStatus: 'VERIFIED' }),
    ]);
  });

  it('tenants cannot add or change domains', async () => {
    const asA = (m: 'post' | 'patch', p: string) => h.http()[m](`${API}${p}`).set('Host', a.host).auth(a.adminToken, { type: 'bearer' });
    const d = await h.owner.tenantDomain.findFirstOrThrow({ where: { tenantId: a.id } });
    expect((await asA('post', '/tenant/domains').send({ domain: 'x.example.com' })).status).toBe(404);
    expect((await asA('patch', `/tenant/domains/${d.id}`).send({ isActive: false })).status).toBe(404);
    expect((await asA('post', `/tenant/domains/${d.id}/verify`)).status).toBe(404);
  });

  it('custom domain: pending -> cannot enable -> verify via DNS TXT -> enable -> serves the tenant', async () => {
    const domain = `${uniq('chit')}.business-a.example`;
    const added = await platform('post', `/tenants/${a.id}/domains`).send({ domain: domain.toUpperCase() });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ domain, verificationStatus: 'PENDING', isActive: false });
    const { recordName, recordValue } = added.body.verificationInstructions;

    expect((await h.http().get(`${API}/public/tenant`).set('Host', domain)).status).toBe(404);
    expect((await platform('patch', `/tenants/${a.id}/domains/${added.body.id}`).send({ isActive: true })).status).toBe(400);

    fakeDns.set(recordName, ['something-else']);
    expect((await platform('post', `/tenants/${a.id}/domains/${added.body.id}/verify`)).body.verificationStatus).toBe('FAILED');

    fakeDns.set(recordName, [recordValue]);
    const verified = await platform('post', `/tenants/${a.id}/domains/${added.body.id}/verify`);
    expect(verified.body.verificationStatus).toBe('VERIFIED');
    expect(verified.body.verificationInstructions).toBeNull();

    expect((await platform('patch', `/tenants/${a.id}/domains/${added.body.id}`).send({ isActive: true, isPrimary: true })).status).toBe(200);
    expect((await h.http().get(`${API}/public/tenant`).set('Host', domain)).body.slug).toBe(a.slug);
    expect((await login(h, domain, a.adminEmail, a.adminPassword)).status).toBe(200);

    // The old primary was demoted; the primary can't be switched off.
    const list = await h.http().get(`${API}/tenant/domains`).set('Host', a.host).auth(a.adminToken, { type: 'bearer' });
    expect(list.body.filter((d: { isPrimary: boolean }) => d.isPrimary).map((d: { domain: string }) => d.domain)).toEqual([domain]);
    expect((await platform('patch', `/tenants/${a.id}/domains/${added.body.id}`).send({ isActive: false })).status).toBe(400);

    const audit = await h.owner.platformAuditLog.findMany({ where: { targetTenantId: a.id, entityId: added.body.id } });
    expect(audit.map((x) => x.action)).toEqual(expect.arrayContaining(['domain.verify', 'domain.update']));
  });

  it('rejects platform domains and duplicates registered for another tenant', async () => {
    expect((await platform('post', `/tenants/${a.id}/domains`).send({ domain: 'evil.platform.test' })).status).toBe(400);
    expect((await platform('post', `/tenants/${a.id}/domains`).send({ domain: b.host })).status).toBe(400);
    const domain = `${uniq('dup')}.example.org`;
    expect((await platform('post', `/tenants/${a.id}/domains`).send({ domain })).status).toBe(201);
    expect((await platform('post', `/tenants/${b.id}/domains`).send({ domain })).status).toBe(409);
  });

  it("cannot act on one tenant's domain through another tenant's path", async () => {
    const bDomain = await h.owner.tenantDomain.findFirstOrThrow({ where: { tenantId: b.id } });
    expect((await platform('post', `/tenants/${a.id}/domains/${bDomain.id}/verify`)).status).toBe(404);
    expect((await platform('patch', `/tenants/${a.id}/domains/${bDomain.id}`).send({ isActive: false })).status).toBe(404);
  });

  it('tenant admins cannot use the platform domain APIs', async () => {
    const r = await h
      .http()
      .post(`${API}/platform/tenants/${a.id}/domains`)
      .set('Host', PLATFORM_HOST)
      .auth(a.adminToken, { type: 'bearer' })
      .send({ domain: 'x.example.net' });
    expect([401, 403]).toContain(r.status);
  });

  it('the retired tenant.domains.manage permission is gone from the catalog and roles', async () => {
    expect(await h.owner.permission.count({ where: { permissionKey: 'tenant.domains.manage' } })).toBe(0);
  });
});
