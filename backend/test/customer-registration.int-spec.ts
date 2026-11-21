import {
  API,
  createHarness,
  customerLogin,
  CUSTOMER_PASSWORD,
  Harness,
  lastOtp,
  mailbox,
  PLATFORM_HOST,
  platformToken,
  provisionTenant,
  registerCustomer,
  setTenantSettings,
  TestTenant,
  uniq,
} from './helpers/harness';

/** Phase 2: customer registration + tenant-controlled email verification (spec 4, 24.2). */
describe('customer registration & email verification', () => {
  let h: Harness;
  let sa: string;

  beforeAll(async () => {
    h = await createHarness();
    sa = await platformToken(h);
  });
  afterAll(() => h.close());

  const verify = (host: string, email: string, otp: string) => h.http().post(`${API}/auth/verify-email-otp`).set('Host', host).send({ email, otp });
  const resend = (host: string, email: string) => h.http().post(`${API}/auth/send-email-otp`).set('Host', host).send({ email });
  const me = (host: string, token: string) => h.http().get(`${API}/auth/me`).set('Host', host).auth(token, { type: 'bearer' });

  describe('tenant with email verification ENABLED (default)', () => {
    let t: TestTenant;
    beforeAll(async () => {
      t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { branding: { displayName: 'Sunrise Crackers', primaryColor: '#d97706', supportEmail: 'help@sunrise.test' } });
    });

    it('requires an OTP, stores only a hash, and never returns the code', async () => {
      const email = `${uniq('v')}@mail.test`;
      const r = await registerCustomer(h, t.host, { email });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'PENDING_VERIFICATION', emailVerified: false, otpDelivery: 'sent' });
      expect(r.body.session).toBeUndefined();

      const otp = lastOtp(h, email);
      expect(JSON.stringify(r.body)).not.toContain(otp);
      const challenge = await h.owner.customerVerificationChallenge.findFirstOrThrow({ where: { email } });
      expect(challenge.otpHash).toMatch(/^[0-9a-f]{64}$/);
      expect(challenge.otpHash).not.toContain(otp);
      expect(challenge.deliveryStatus).toBe('SENT');
    });

    it('uses the common template with the tenant branding filled in', async () => {
      const email = `${uniq('tpl')}@mail.test`;
      await registerCustomer(h, t.host, { email, name: 'Arun <b>K</b>' });
      const msg = mailbox(h).lastTo(email)!;
      expect(msg.subject).toBe('Verify your email address');
      expect(msg.html).toContain('Sunrise Crackers');
      expect(msg.html).toContain('#d97706');
      expect(msg.html).toContain('help@sunrise.test');
      expect(msg.html).toContain('Arun &lt;b&gt;K&lt;/b&gt;'); // escaped
      expect(msg.text).toContain('This code expires in 5 minutes.');
      expect(msg.text).toContain('Please do not share this code with anyone.');
    });

    it('blocks sign-in until verified, then the correct OTP activates and signs in', async () => {
      const email = `${uniq('ok')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const early = await customerLogin(h, t.host, email);
      expect(early.status).toBe(403);
      expect(early.body.code).toBe('email_verification_required');

      const ok = await verify(t.host, email, lastOtp(h, email));
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ verified: true, status: 'ACTIVE' });
      expect(ok.body.session.accessToken).toBeTruthy();

      const profile = await me(t.host, ok.body.session.accessToken);
      expect(profile.body).toMatchObject({ scope: 'customer', customer: { status: 'ACTIVE', emailVerified: true, emailVerificationRequired: false } });
      expect((await customerLogin(h, t.host, email)).status).toBe(200);
    });

    it('rejects an incorrect OTP and reports attempts remaining', async () => {
      const email = `${uniq('bad')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const wrong = lastOtp(h, email) === '000000' ? '111111' : '000000';
      const r = await verify(t.host, email, wrong);
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'otp_invalid', details: { attemptsRemaining: 4 } });
      const c = await h.owner.customer.findFirstOrThrow({ where: { email } });
      expect(c.emailVerifiedAt).toBeNull();
    });

    it('locks the challenge after 5 attempts - even the right code then fails', async () => {
      const email = `${uniq('lock')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const otp = lastOtp(h, email);
      const wrong = otp === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) await verify(t.host, email, wrong);
      const r = await verify(t.host, email, otp);
      expect(r.status).toBe(400);
      expect(['otp_locked', 'otp_invalid']).toContain(r.body.code);
      expect((await h.owner.customerVerificationChallenge.findFirstOrThrow({ where: { email } })).status).toBe('LOCKED');
    });

    it('rejects an expired OTP', async () => {
      const email = `${uniq('exp')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      await h.owner.customerVerificationChallenge.updateMany({ where: { email }, data: { expiresAt: new Date(Date.now() - 1000) } });
      const r = await verify(t.host, email, lastOtp(h, email));
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('otp_expired');
    });

    it('rejects a reused OTP', async () => {
      const email = `${uniq('reuse')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const otp = lastOtp(h, email);
      expect((await verify(t.host, email, otp)).status).toBe(200);
      expect((await verify(t.host, email, otp)).status).toBe(400);
    });

    it('a resend invalidates the previous code', async () => {
      const email = `${uniq('rs')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const first = lastOtp(h, email);
      expect((await resend(t.host, email)).status).toBe(200);
      const second = lastOtp(h, email);
      expect(await h.owner.customerVerificationChallenge.count({ where: { email, status: 'INVALIDATED' } })).toBe(1);
      if (first !== second) expect((await verify(t.host, email, first)).status).toBe(400);
      expect((await verify(t.host, email, second)).status).toBe(200);
    });

    it('email provider failure never marks the email verified', async () => {
      const email = `${uniq('fail')}@mail.test`;
      mailbox(h).failNext = 1;
      const r = await registerCustomer(h, t.host, { email });
      expect(r.status).toBe(201);
      expect(r.body.otpDelivery).toBe('failed');
      const c = await h.owner.customer.findFirstOrThrow({ where: { email } });
      expect(c).toMatchObject({ status: 'PENDING_VERIFICATION', emailVerifiedAt: null });
      expect((await h.owner.customerVerificationChallenge.findFirstOrThrow({ where: { email } })).deliveryStatus).toBe('FAILED');
      expect(await h.owner.customerVerificationLog.count({ where: { email, eventType: 'OTP_SEND_FAILED' } })).toBe(1);
      // Recovery: resend works once the provider is back.
      await resend(t.host, email);
      expect((await verify(t.host, email, lastOtp(h, email))).status).toBe(200);
    });

    it('send-email-otp is vague for unknown emails and sends nothing', async () => {
      const before = mailbox(h).sent.length;
      const r = await resend(t.host, 'nobody@nowhere.test');
      expect(r.status).toBe(200);
      expect(r.body.message).toMatch(/If this email needs verification/);
      expect(mailbox(h).sent.length).toBe(before);
    });

    it('limits OTP requests per email per hour', async () => {
      const email = `${uniq('rl')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      for (let i = 0; i < 4; i++) expect((await resend(t.host, email)).status).toBe(200);
      const blocked = await resend(t.host, email);
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('otp_rate_limited');
      expect(await h.owner.customerVerificationLog.count({ where: { email, eventType: 'OTP_RATE_LIMITED' } })).toBeGreaterThanOrEqual(1);
    });

    it('re-registering an unverified email restarts verification instead of failing', async () => {
      const email = `${uniq('again')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const again = await registerCustomer(h, t.host, { email, name: 'Corrected Name' });
      expect(again.status).toBe(201);
      expect(again.body.status).toBe('PENDING_VERIFICATION');
      expect((await h.owner.customer.findFirstOrThrow({ where: { email } })).name).toBe('Corrected Name');
    });

    it('rejects registering an email that already has an active account', async () => {
      const email = `${uniq('dup')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      await verify(t.host, email, lastOtp(h, email));
      const r = await registerCustomer(h, t.host, { email });
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('account_exists');
    });
  });

  describe('tenant with email verification DISABLED', () => {
    let t: TestTenant;
    beforeAll(async () => {
      t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireEmailVerification: false });
    });

    it('skips the OTP, signs the customer in, and keeps the email UNVERIFIED', async () => {
      const email = `${uniq('nov')}@mail.test`;
      const before = mailbox(h).sent.length;
      const r = await registerCustomer(h, t.host, { email });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'ACTIVE', emailVerified: false });
      expect(r.body.otpDelivery).toBeUndefined();
      expect(r.body.session.accessToken).toBeTruthy();
      expect(mailbox(h).sent.length).toBe(before);

      const c = await h.owner.customer.findFirstOrThrow({ where: { email } });
      expect(c.emailVerifiedAt).toBeNull();
      expect(await h.owner.customerVerificationChallenge.count({ where: { email } })).toBe(0);
      expect(await h.owner.customerVerificationLog.count({ where: { email, eventType: 'VERIFICATION_SKIPPED' } })).toBe(1);
      expect((await me(t.host, r.body.session.accessToken)).body.customer).toMatchObject({ emailVerified: false, emailVerificationRequired: false });
    });

    it('when verification is switched back on, existing unverified customers are prompted and can verify', async () => {
      const email = `${uniq('later')}@mail.test`;
      const r = await registerCustomer(h, t.host, { email });
      const token = r.body.session.accessToken as string;
      await setTenantSettings(h, t, { requireEmailVerification: true });
      try {
        expect((await me(t.host, token)).body.customer).toMatchObject({ status: 'ACTIVE', emailVerified: false, emailVerificationRequired: true });
        expect((await resend(t.host, email)).status).toBe(200);
        const ok = await verify(t.host, email, lastOtp(h, email));
        expect(ok.body.status).toBe('ACTIVE');
        expect((await h.owner.customer.findFirstOrThrow({ where: { email } })).emailVerifiedAt).not.toBeNull();
      } finally {
        await setTenantSettings(h, t, { requireEmailVerification: false });
      }
    });
  });

  describe('customer approval', () => {
    it('verification ON + approval ON: verified customers wait for approval', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireCustomerApproval: true });
      const email = `${uniq('ap')}@mail.test`;
      await registerCustomer(h, t.host, { email });
      const v = await verify(t.host, email, lastOtp(h, email));
      expect(v.body.status).toBe('PENDING_APPROVAL');
    });

    it('verification OFF + approval ON: approve -> active; reject -> blocked and signed out', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireEmailVerification: false, requireCustomerApproval: true });
      const a = await registerCustomer(h, t.host);
      const b = await registerCustomer(h, t.host);
      expect(a.body.status).toBe('PENDING_APPROVAL');

      const pending = await h.http().get(`${API}/customers`).query({ status: 'PENDING_APPROVAL' }).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
      expect(pending.body.total).toBe(2);
      const [ca, cb] = [a, b].map((r) => pending.body.items.find((c: { email: string }) => c.email === r.body.email));

      const approved = await h.http().post(`${API}/customers/${ca.id}/approve`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
      expect(approved.body.status).toBe('ACTIVE');
      expect(approved.body.approvedAt).toBeTruthy();

      const rejected = await h.http().post(`${API}/customers/${cb.id}/reject`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' }).send({ reason: 'Outside service area' });
      expect(rejected.body.status).toBe('REJECTED');
      expect((await me(t.host, b.body.session.accessToken)).status).toBe(401);
      const login = await customerLogin(h, t.host, b.body.email);
      expect(login.status).toBe(403);
      expect(login.body.code).toBe('registration_rejected');

      const audit = await h.owner.auditLog.findMany({ where: { tenantId: t.id, action: { in: ['customer.approve', 'customer.reject'] } } });
      expect(audit).toHaveLength(2);
    });

    it('only PENDING_APPROVAL customers can be approved', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireEmailVerification: false });
      const r = await registerCustomer(h, t.host);
      const c = await h.owner.customer.findFirstOrThrow({ where: { email: r.body.email } });
      const res = await h.http().post(`${API}/customers/${c.id}/approve`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('invalid_transition');
    });
  });

  describe('registration entry points', () => {
    it('subdomain and central portal share one backend and record the source', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireEmailVerification: false });
      const sub = await registerCustomer(h, t.host);
      const central = await registerCustomer(h, PLATFORM_HOST, {}, { 'X-Tenant-Slug': t.slug });
      expect(central.status).toBe(201);
      const rows = await h.owner.customer.findMany({ where: { tenantId: t.id }, orderBy: { createdAt: 'asc' } });
      expect(rows.map((c) => [c.email, c.registrationSource])).toEqual([
        [sub.body.email, 'TENANT_SUBDOMAIN'],
        [central.body.email, 'CENTRAL_PORTAL'],
      ]);
      expect(rows.map((c) => c.customerNumber)).toEqual(['CUS-000001', 'CUS-000002']);
    });

    it('respects the "allow self-registration" setting', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { allowCustomerRegistration: false });
      const r = await registerCustomer(h, t.host);
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('registration_closed');
    });

    it('public branding exposes the registration policy', async () => {
      const t = await provisionTenant(h, sa);
      await setTenantSettings(h, t, { requireCustomerApproval: true, branding: { primaryColor: '#059669' } });
      const r = await h.http().get(`${API}/public/tenant/branding`).set('Host', t.host);
      expect(r.body).toMatchObject({ slug: t.slug, primaryColor: '#059669', registration: { open: true, requiresEmailVerification: true, requiresApproval: true } });
    });

    it('the same email can hold independent accounts at two businesses', async () => {
      const a = await provisionTenant(h, sa);
      const b = await provisionTenant(h, sa);
      await setTenantSettings(h, a, { requireEmailVerification: false });
      await setTenantSettings(h, b, { requireEmailVerification: false });
      const email = `${uniq('both')}@mail.test`;
      expect((await registerCustomer(h, a.host, { email })).status).toBe(201);
      expect((await registerCustomer(h, b.host, { email, password: 'Different!2345' })).status).toBe(201);
      expect((await customerLogin(h, a.host, email, CUSTOMER_PASSWORD)).status).toBe(200);
      expect((await customerLogin(h, b.host, email, 'Different!2345')).status).toBe(200);
      expect((await customerLogin(h, b.host, email, CUSTOMER_PASSWORD)).status).toBe(401);
    });
  });
});

describe('OTP resend cooldown', () => {
  let h: Harness;
  const previous = process.env.OTP_RESEND_COOLDOWN_SECONDS;

  beforeAll(async () => {
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '60';
    h = await createHarness();
  });
  afterAll(async () => {
    process.env.OTP_RESEND_COOLDOWN_SECONDS = previous;
    await h.close();
  });

  it('refuses a new code within 60 seconds of the last one', async () => {
    const t = await provisionTenant(h, await platformToken(h));
    const r = await registerCustomer(h, t.host);
    const again = await h.http().post(`${API}/auth/send-email-otp`).set('Host', t.host).send({ email: r.body.email });
    expect(again.status).toBe(429);
    expect(again.body.code).toBe('otp_cooldown');
    expect(again.body.details.retryAfterSeconds).toBeGreaterThan(50);
  });
});
