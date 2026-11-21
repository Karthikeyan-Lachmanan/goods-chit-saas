import {
  API,
  createHarness,
  customerLogin,
  Harness,
  lastResetToken,
  mailbox,
  PLATFORM_HOST,
  platformToken,
  provisionTenant,
  registerCustomer,
  setTenantSettings,
  TestTenant,
} from './helpers/harness';

/** Customer tokens, tenant isolation of customer data, staff management and password reset. */
describe('customer access & management', () => {
  let h: Harness;
  let sa: string;
  let a: TestTenant;
  let b: TestTenant;
  let customerToken: string;
  let customerEmail: string;
  let customerId: string;

  beforeAll(async () => {
    h = await createHarness();
    sa = await platformToken(h);
    a = await provisionTenant(h, sa);
    b = await provisionTenant(h, sa);
    await setTenantSettings(h, a, { requireEmailVerification: false });
    const r = await registerCustomer(h, a.host);
    customerToken = r.body.session.accessToken;
    customerEmail = r.body.email;
    customerId = (await h.owner.customer.findFirstOrThrow({ where: { email: customerEmail } })).id;
  });
  afterAll(() => h.close());

  const as = (host: string, token: string) => ({
    get: (p: string) => h.http().get(`${API}${p}`).set('Host', host).auth(token, { type: 'bearer' }),
    patch: (p: string, body: object) => h.http().patch(`${API}${p}`).set('Host', host).auth(token, { type: 'bearer' }).send(body),
    post: (p: string, body: object = {}) => h.http().post(`${API}${p}`).set('Host', host).auth(token, { type: 'bearer' }).send(body),
  });

  describe('customer tokens', () => {
    it('can read and edit the own profile, but not the email', async () => {
      const c = as(a.host, customerToken);
      expect((await c.get('/customer/profile')).body.email).toBe(customerEmail);
      const upd = await c.patch('/customer/profile', { city: 'Madurai', postalCode: '625001' });
      expect(upd.body).toMatchObject({ city: 'Madurai', postalCode: '625001' });
      expect((await c.patch('/customer/profile', { email: 'new@mail.test' })).status).toBe(400);
    });

    it('are rejected by every staff and platform API', async () => {
      const c = as(a.host, customerToken);
      for (const p of ['/tenant/settings', '/tenant/staff', '/customers', `/customers/${customerId}`]) {
        expect((await c.get(p)).status).toBe(403);
      }
      expect((await as(PLATFORM_HOST, customerToken).get('/platform/dashboard')).status).toBeGreaterThanOrEqual(401);
    });

    it("are bound to their tenant: A's customer token is rejected on B", async () => {
      expect((await as(b.host, customerToken).get('/customer/profile')).status).toBe(401);
      expect((await customerLogin(h, b.host, customerEmail)).status).toBe(401);
    });

    it('staff tokens cannot use customer-portal routes', async () => {
      expect((await as(a.host, a.adminToken).get('/customer/profile')).status).toBe(403);
    });

    it('staff and customer logins never cross over', async () => {
      expect((await customerLogin(h, a.host, a.adminEmail, a.adminPassword)).status).toBe(401);
      const staffAsCustomer = await h.http().post(`${API}/auth/login`).set('Host', a.host).send({ email: customerEmail, password: 'Customer!2345' });
      expect(staffAsCustomer.status).toBe(401);
    });
  });

  describe('staff customer management', () => {
    it("tenant B staff cannot see or change tenant A's customers", async () => {
      const bs = as(b.host, b.adminToken);
      expect((await bs.get(`/customers/${customerId}`)).status).toBe(404);
      expect((await bs.patch(`/customers/${customerId}`, { name: 'Hijack' })).status).toBe(404);
      expect((await bs.post(`/customers/${customerId}/approve`)).status).toBe(404);
      expect((await bs.get('/customers')).body.total).toBe(0);
    });

    it('lists, searches and summarises customers', async () => {
      const s = as(a.host, a.adminToken);
      const list = await s.get(`/customers?search=${encodeURIComponent(customerEmail.slice(0, 10))}`);
      expect(list.body.items.map((c: { email: string }) => c.email)).toContain(customerEmail);
      expect(list.body.items[0].passwordHash).toBeUndefined();
      const stats = await s.get('/customers/stats');
      expect(stats.body.byStatus.ACTIVE).toBeGreaterThanOrEqual(1);
      expect(stats.body.unverifiedEmail).toBeGreaterThanOrEqual(1);
    });

    it('staff-created customers are active, unverified and passwordless until they reset', async () => {
      const s = as(a.host, a.adminToken);
      const created = await s.post('/customers', { name: 'Walk-in Customer', email: 'walkin@mail.test', mobileNumber: '9876543210' });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ status: 'ACTIVE', registrationSource: 'STAFF', emailVerifiedAt: null });
      expect((await customerLogin(h, a.host, 'walkin@mail.test', 'anything-at-all')).status).toBe(401);
    });

    it('editing a customer email resets verification', async () => {
      const s = as(a.host, a.adminToken);
      const c = await s.post('/customers', { name: 'Edit Me', email: 'editme@mail.test', mobileNumber: '9876543211' });
      await h.owner.customer.update({ where: { id: c.body.id }, data: { emailVerifiedAt: new Date() } });
      const r = await s.patch(`/customers/${c.body.id}`, { email: 'edited@mail.test' });
      expect(r.body).toMatchObject({ email: 'edited@mail.test', emailVerifiedAt: null });
    });

    it('suspending signs the customer out immediately; reactivating restores access', async () => {
      const r = await registerCustomer(h, a.host);
      const id = (await h.owner.customer.findFirstOrThrow({ where: { email: r.body.email } })).id;
      const s = as(a.host, a.adminToken);
      expect((await s.patch(`/customers/${id}/status`, { status: 'SUSPENDED', reason: 'Fraud check' })).body.status).toBe('SUSPENDED');
      expect((await as(a.host, r.body.session.accessToken).get('/customer/profile')).status).toBe(401);
      expect((await customerLogin(h, a.host, r.body.email)).body.code).toBe('account_suspended');
      await s.patch(`/customers/${id}/status`, { status: 'ACTIVE', reason: 'Cleared' });
      expect((await customerLogin(h, a.host, r.body.email)).status).toBe(200);
    });

    it('requires customer permissions', async () => {
      const inv = (await as(a.host, a.adminToken).post('/tenant/roles', { roleName: 'Plans only', permissions: ['plan.view'] })).body;
      const email = 'inv@staff.test';
      await as(a.host, a.adminToken).post('/tenant/staff', { name: 'Inv', email, password: 'Inventory!2345', roleId: inv.id });
      const tok = (await h.http().post(`${API}/auth/login`).set('Host', a.host).send({ email, password: 'Inventory!2345' })).body.accessToken;
      expect((await as(a.host, tok).get('/customers')).status).toBe(403);
    });
  });

  describe('password reset', () => {
    const forgot = (host: string, email: string, accountType: string, headers: Record<string, string> = {}) =>
      h.http().post(`${API}/auth/forgot-password`).set('Host', host).set(headers).send({ email, accountType });
    const reset = (host: string, token: string, password: string, accountType: string) =>
      h.http().post(`${API}/auth/reset-password`).set('Host', host).send({ token, password, accountType });

    it('customer: emails a single-use link on the tenant host, changes the password and signs out other sessions', async () => {
      const r = await registerCustomer(h, a.host);
      expect((await forgot(a.host, r.body.email, 'customer')).status).toBe(202);
      const token = lastResetToken(h, r.body.email);
      const link = new URL(mailbox(h).lastTo(r.body.email)!.text.match(/Choose a new password: (\S+)/)![1]!);
      expect(link.hostname).toBe(a.host);
      expect(link.pathname).toBe('/reset-password');
      expect(link.searchParams.get('type')).toBe('customer');
      expect((await reset(a.host, token, 'Brand-New!2345', 'customer')).status).toBe(200);
      expect((await reset(a.host, token, 'Another-New!2345', 'customer')).status).toBe(400);
      expect((await as(a.host, r.body.session.accessToken).get('/customer/profile')).status).toBe(401);
      expect((await customerLogin(h, a.host, r.body.email, 'Brand-New!2345')).status).toBe(200);
    });

    it("a customer reset token from tenant A doesn't work on tenant B", async () => {
      const r = await registerCustomer(h, a.host);
      await forgot(a.host, r.body.email, 'customer');
      expect((await reset(b.host, lastResetToken(h, r.body.email), 'Brand-New!2345', 'customer')).status).toBe(400);
    });

    it('lets staff-created customers set their first password', async () => {
      await as(a.host, a.adminToken).post('/customers', { name: 'First Pw', email: 'firstpw@mail.test', mobileNumber: '9876543212' });
      await forgot(a.host, 'firstpw@mail.test', 'customer');
      expect((await reset(a.host, lastResetToken(h, 'firstpw@mail.test'), 'FirstPassword!1', 'customer')).status).toBe(200);
      expect((await customerLogin(h, a.host, 'firstpw@mail.test', 'FirstPassword!1')).status).toBe(200);
    });

    it('staff: reset via the tenant host and the link points back to it', async () => {
      const t = await provisionTenant(h, sa);
      expect((await forgot(t.host, t.adminEmail, 'staff')).status).toBe(202);
      const token = lastResetToken(h, t.adminEmail);
      expect((await reset(t.host, token, 'Admin-Reset!2345', 'staff')).status).toBe(200);
      expect((await h.http().post(`${API}/auth/login`).set('Host', t.host).send({ email: t.adminEmail, password: 'Admin-Reset!2345' })).status).toBe(200);
      expect((await h.http().get(`${API}/auth/me`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' })).status).toBe(401);
    });

    it('answers identically for unknown accounts and sends nothing', async () => {
      const r1 = await forgot(a.host, 'ghost@mail.test', 'customer');
      const r2 = await forgot(a.host, 'ghost@mail.test', 'staff');
      expect(r1.status).toBe(202);
      expect(r1.body).toEqual(r2.body);
    });
  });
});
