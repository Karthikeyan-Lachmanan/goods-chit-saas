import { addMonths, todayIn } from '../src/common/utils/dates';
import { API, createHarness, Harness, platformToken, provisionTenant, setTenantSettings, TestTenant, uniq, uniqueMobile } from './helpers/harness';

/** A published monthly chit plan with a 2-EMI bonus. */
function chitConfig(over: Record<string, unknown> = {}) {
  return {
    totalValue: '12000', durationValue: 12, durationUnit: 'MONTHS', installmentFrequency: 'MONTHLY', installmentCount: 12,
    defaultInstallmentAmount: '1000', scheduleType: 'FIXED_DATES', startDate: addMonths(todayIn('Asia/Kolkata'), 1), installments: [],
    gracePeriodDays: 5, lateFeeType: 'NONE', allowPartialPayment: true, allowAdvancePayment: false,
    maturityBenefitType: 'FIXED_GOODS_VALUE', maturityBenefitDescription: 'Gold worth the chit value', items: [],
    bonusType: 'EMI_COUNT', bonusValue: '2', ...over,
  };
}

describe('quick sign-up & member lookup (no customer account)', () => {
  let h: Harness;
  let sa: string;
  let t: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    sa = await platformToken(h);
    t = await provisionTenant(h, sa);
  });
  afterAll(() => h.close());

  const staff = (tenant: TestTenant = t) => ({
    get: (p: string) => h.http().get(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }),
    post: (p: string, b: object = {}) => h.http().post(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }).send(b),
    patch: (p: string, b: object) => h.http().patch(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }).send(b),
  });
  const pub = (p: string, b: object, tenant: TestTenant = t) => h.http().post(`${API}${p}`).set('Host', tenant.host).send(b);

  async function plan(tenant: TestTenant = t) {
    const c = await staff(tenant).post('/goods-plans', { planName: uniq('Chit'), config: chitConfig() });
    await staff(tenant).post(`/goods-plans/${c.body.id}/publish`);
    return c.body.id as string;
  }
  const join = (planId: string, over: Record<string, unknown> = {}, tenant: TestTenant = t) =>
    pub('/public/quick-join', { name: 'Lakshmi Devi', mobileNumber: uniqueMobile(), planId, acceptTerms: true, idempotencyKey: uniq('k'), ...over }, tenant);

  it('onboards the customer and their plan in one step, without email or password', async () => {
    const planId = await plan();
    const mobile = uniqueMobile();
    const r = await join(planId, { mobileNumber: mobile, city: 'Sivakasi' });
    expect(r.status).toBe(201);
    expect(r.body.member).toMatchObject({ name: 'Lakshmi Devi', status: 'ACTIVE' });
    expect(r.body.member.memberId).toMatch(/^CUS-\d{6}$/);
    expect(r.body.member.mobile).toMatch(/•+\d{4}$/);
    expect(r.body.plan).toMatchObject({ status: 'PENDING_APPROVAL', terms: { maturityValue: '14000.00' } });
    expect(r.body.plan.installments).toHaveLength(12);

    const row = await h.owner.customer.findFirstOrThrow({ where: { customerNumber: r.body.member.memberId, tenantId: t.id } });
    expect(row).toMatchObject({ email: null, passwordHash: null, registrationSource: 'TENANT_SUBDOMAIN' });
    // Listed for staff straight away, with the plan awaiting approval.
    const list = await staff().get(`/customers?search=${encodeURIComponent(r.body.member.memberId)}`);
    expect(list.body.items[0].plans).toEqual([expect.objectContaining({ planId, status: 'PENDING_APPROVAL' })]);
  });

  it('plan terms & conditions (Tamil + English) are shown publicly and frozen into the member\'s plan', async () => {
    const terms = { en: ['This is a 10-month plan.', '  ', 'Pay by the 10th.'], ta: ['இந்த சீட்டு 10 மாத தவணை திட்டம்.'] };
    const created = await staff().post('/goods-plans', { planName: uniq('Terms'), config: chitConfig({ termsAndConditions: terms }) });
    expect(created.status).toBe(201);
    await staff().post(`/goods-plans/${created.body.id}/publish`);
    const publicPlan = await h.http().get(`${API}/public/tenant/goods-plans/${created.body.id}`).set('Host', t.host);
    expect(publicPlan.body.config.termsAndConditions).toEqual({ en: ['This is a 10-month plan.', 'Pay by the 10th.'], ta: terms.ta }); // blank lines dropped
    const r = await join(created.body.id);
    expect(r.body.plan.terms.config.termsAndConditions.ta).toEqual(terms.ta);
    // Too many / too long lines are refused.
    const bad = await staff().post('/goods-plans', { planName: uniq('Bad'), config: chitConfig({ termsAndConditions: { en: ['x'.repeat(501)], ta: [] } }) });
    expect(bad.status).toBe(400);
  });

  it('members see their plan with member ID + mobile, however they type them', async () => {
    const planId = await plan();
    const r = await join(planId); // signs up as "+91 9xxxxxxxxx"
    const id: string = r.body.member.memberId;
    const digits = (await h.owner.customer.findFirstOrThrow({ where: { customerNumber: id, tenantId: t.id } })).mobileNumber!.replace(/\D/g, '').slice(-10);

    const ok = await pub('/public/member-lookup', { memberId: id.toLowerCase().replace('-', ''), mobileNumber: digits });
    expect(ok.status).toBe(200);
    expect(ok.body.member.memberId).toBe(id);
    expect(ok.body.plan.summary).toMatchObject({ installmentCount: 12, totalPaid: '0.00' });
    expect(ok.body.plan).not.toHaveProperty('customer'); // no staff-only data

    const wrongMobile = await pub('/public/member-lookup', { memberId: id, mobileNumber: '9000000001' });
    const wrongId = await pub('/public/member-lookup', { memberId: 'CUS-999999', mobileNumber: digits });
    expect(wrongMobile.status).toBe(404);
    expect(wrongId.status).toBe(404);
    expect(wrongMobile.body.message).toBe(wrongId.body.message); // does not reveal which part was wrong
  });

  it('a registered mobile cannot sign up again, and its member ID is never revealed', async () => {
    const planId = await plan();
    const mobile = uniqueMobile();
    const first = await join(planId, { mobileNumber: mobile });
    const again = await join(planId, { mobileNumber: mobile.replace('+91 ', '') });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('mobile_registered');
    expect(JSON.stringify(again.body)).not.toContain(first.body.member.memberId);
  });

  it('a retried request returns the same member, and a failed join leaves no customer behind', async () => {
    const planId = await plan();
    const body = { name: 'Retry Ravi', mobileNumber: uniqueMobile(), planId, acceptTerms: true, idempotencyKey: uniq('k') };
    const a = await pub('/public/quick-join', body);
    const b = await pub('/public/quick-join', body);
    expect(b.status).toBe(201);
    expect(b.body.member.memberId).toBe(a.body.member.memberId);

    await staff().patch(`/goods-plans/${planId}/status`, { status: 'PAUSED' });
    const mobile = uniqueMobile();
    const closed = await join(planId, { mobileNumber: mobile });
    expect(closed.status).toBe(400);
    expect(await h.owner.customer.count({ where: { tenantId: t.id, mobileNumber: mobile } })).toBe(0);
  });

  it('respects the business settings: sign-ups closed, account approval', async () => {
    const t2 = await provisionTenant(h, sa);
    const planId = await plan(t2);
    await setTenantSettings(h, t2, { allowCustomerRegistration: false });
    expect((await join(planId, {}, t2)).status).toBe(403);
    await setTenantSettings(h, t2, { allowCustomerRegistration: true, requireCustomerApproval: true });
    const r = await join(planId, {}, t2);
    expect(r.body.member.status).toBe('PENDING_APPROVAL');
    expect(r.body.plan.status).toBe('PENDING_APPROVAL');
    expect((await join(planId, { acceptTerms: false }, t2)).status).toBe(400);
  });

  it('one open plan per customer, everywhere; a new plan is possible once the old one is closed', async () => {
    const p1 = await plan();
    const p2 = await plan();
    const c = await staff().post('/customers', { name: 'Walk-in Kumar', mobileNumber: uniqueMobile() }); // email optional for staff too
    expect(c.status).toBe(201);
    const s1 = await staff().post('/subscriptions', { customerId: c.body.id, planId: p1, idempotencyKey: uniq('k') });
    expect(s1.status).toBe(201);
    const s2 = await staff().post('/subscriptions', { customerId: c.body.id, planId: p2, idempotencyKey: uniq('k') });
    expect(s2.status).toBe(409);
    expect(s2.body.code).toBe('customer_has_open_plan');
    expect(s2.body.message).toContain(s1.body.subscriptionNumber); // staff see which plan
    await staff().post(`/subscriptions/${s1.body.id}/cancel`, { reason: 'Switching plans' });
    expect((await staff().post('/subscriptions', { customerId: c.body.id, planId: p2, idempotencyKey: uniq('k') })).status).toBe(201);
  });

  it('the database refuses a second open plan even if the service check is bypassed', async () => {
    const p1 = await plan();
    const r = await join(p1);
    const sub = await h.owner.subscription.findFirstOrThrow({ where: { tenantId: t.id, customer: { customerNumber: r.body.member.memberId } } });
    const { id: _id, subscriptionNumber: _n, idempotencyKey: _k, createdAt: _c, updatedAt: _u, ...copy } = sub;
    await expect(h.owner.subscription.create({ data: { ...copy, subscriptionNumber: uniq('SUBX').slice(0, 30) } })).rejects.toThrow(/Unique constraint|one_open_plan/i);
  });

  it('mobile numbers are unique per business for staff-added customers too', async () => {
    const mobile = uniqueMobile();
    const a = await staff().post('/customers', { name: 'First', mobileNumber: mobile });
    const b = await staff().post('/customers', { name: 'Second', mobileNumber: mobile.replace(/\s/g, '') });
    expect(a.status).toBe(201);
    expect(b.status).toBe(409);
    expect(b.body.message).toContain(a.body.customerNumber);
    // Another business may have a customer with the same number.
    const t3 = await provisionTenant(h, sa);
    expect((await staff(t3).post('/customers', { name: 'Elsewhere', mobileNumber: mobile })).status).toBe(201);
  });
});
