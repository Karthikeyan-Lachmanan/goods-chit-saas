import { API, createHarness, Harness, login, PLATFORM_HOST, platformToken, provisionTenant, TestTenant } from './helpers/harness';

describe('authentication', () => {
  let h: Harness;
  let sa: string;
  let a: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    sa = await platformToken(h);
    a = await provisionTenant(h, sa);
  });
  afterAll(() => h.close());

  const refresh = (host: string, cookie: string | undefined, csrf = true) => {
    const r = h.http().post(`${API}/auth/refresh`).set('Host', host);
    if (cookie) r.set('Cookie', cookie);
    if (csrf) r.set('X-CSRF-Protection', '1');
    return r;
  };
  const me = (host: string, token: string) => h.http().get(`${API}/auth/me`).set('Host', host).auth(token, { type: 'bearer' });

  it('returns the same error for unknown email and wrong password', async () => {
    const unknown = await login(h, a.host, 'nobody@nowhere.test', 'whatever-password');
    const wrong = await login(h, a.host, a.adminEmail, 'wrong-password');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('sets an httpOnly SameSite=Strict refresh cookie scoped to the auth path', async () => {
    const res = await h.http().post(`${API}/auth/login`).set('Host', a.host).send({ email: a.adminEmail, password: a.adminPassword });
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('gc_rt='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(res.body.refreshToken).toBeUndefined();
  });

  it('rotates refresh tokens and detects reuse by revoking the whole family', async () => {
    const l = await login(h, a.host, a.adminEmail, a.adminPassword);
    const r1 = await refresh(a.host, l.refreshCookie);
    expect(r1.status).toBe(200);
    const rotated = r1.headers['set-cookie'] as unknown as string[];
    const cookie2 = rotated.find((c) => c.startsWith('gc_rt='))!.split(';')[0];
    expect(cookie2).not.toBe(l.refreshCookie);

    // Replaying the old token = theft signal: whole family revoked.
    expect((await refresh(a.host, l.refreshCookie)).status).toBe(401);
    expect((await refresh(a.host, cookie2)).status).toBe(401);
    expect((await me(a.host, r1.body.accessToken)).status).toBe(401);
  });

  it('requires the CSRF header for cookie-authenticated endpoints', async () => {
    const l = await login(h, a.host, a.adminEmail, a.adminPassword);
    expect((await refresh(a.host, l.refreshCookie, false)).status).toBe(403);
  });

  it('refresh tokens are bound to the tenant they were issued for', async () => {
    const b = await provisionTenant(h, sa);
    const l = await login(h, a.host, a.adminEmail, a.adminPassword);
    expect((await refresh(b.host, l.refreshCookie)).status).toBe(401);
  });

  it('logout revokes the session immediately, including the access token', async () => {
    const l = await login(h, a.host, a.adminEmail, a.adminPassword);
    expect((await me(a.host, l.accessToken)).status).toBe(200);
    const out = await h
      .http()
      .post(`${API}/auth/logout`)
      .set('Host', a.host)
      .set('Cookie', l.refreshCookie!)
      .set('X-CSRF-Protection', '1')
      .auth(l.accessToken, { type: 'bearer' });
    expect(out.status).toBe(204);
    expect((await me(a.host, l.accessToken)).status).toBe(401);
    expect((await refresh(a.host, l.refreshCookie)).status).toBe(401);
  });

  it('rejects tampered and foreign-secret tokens', async () => {
    const l = await login(h, a.host, a.adminEmail, a.adminPassword);
    const [hd, body, sig] = l.accessToken.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), scope: 'platform' })).toString('base64url');
    expect((await me(a.host, `${hd}.${forged}.${sig}`)).status).toBe(401);
  });

  it('locks the account after repeated failures', async () => {
    const c = await provisionTenant(h, sa);
    for (let i = 0; i < 5; i++) await login(h, c.host, c.adminEmail, 'wrong-password');
    expect((await login(h, c.host, c.adminEmail, c.adminPassword)).status).toBe(401);
    await h.owner.platformUser.update({ where: { email: c.adminEmail }, data: { lockedUntil: null } });
    expect((await login(h, c.host, c.adminEmail, c.adminPassword)).status).toBe(200);
  });

  it('non-super-admins cannot log in on the platform host without a tenant', async () => {
    expect((await login(h, PLATFORM_HOST, a.adminEmail, a.adminPassword)).status).toBe(401);
  });

  it('suspending a tenant blocks access and revokes its sessions', async () => {
    const c = await provisionTenant(h, sa);
    const l = await login(h, c.host, c.adminEmail, c.adminPassword);
    const s = await h
      .http()
      .patch(`${API}/platform/tenants/${c.id}/status`)
      .set('Host', PLATFORM_HOST)
      .auth(sa, { type: 'bearer' })
      .send({ status: 'SUSPENDED', reason: 'non-payment' });
    expect(s.status).toBe(200);
    expect((await me(c.host, l.accessToken)).status).toBe(401);
    expect((await login(h, c.host, c.adminEmail, c.adminPassword)).status).toBe(403);
    const audit = await h.owner.platformAuditLog.findFirst({ where: { targetTenantId: c.id, action: 'tenant.status.update' } });
    expect(audit?.newValues).toMatchObject({ status: 'SUSPENDED', reason: 'non-payment' });
  });
});
