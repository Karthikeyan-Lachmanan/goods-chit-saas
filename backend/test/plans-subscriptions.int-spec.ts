import { PrismaService } from '../src/database/prisma.service';
import { addDays, addMonths, todayIn } from '../src/common/utils/dates';
import {
  API,
  createHarness,
  CUSTOMER_PASSWORD,
  customerLogin,
  Harness,
  platformToken,
  provisionTenant,
  registerCustomer,
  setTenantSettings,
  TestTenant,
  uniq,
} from './helpers/harness';

const TODAY = () => todayIn('Asia/Kolkata');

/** A valid FIXED_DATES monthly plan; override anything. */
function cfg(over: Record<string, unknown> = {}) {
  const start = addMonths(TODAY(), 1);
  return {
    totalValue: '12000',
    durationValue: 12,
    durationUnit: 'MONTHS',
    installmentFrequency: 'MONTHLY',
    installmentCount: 12,
    defaultInstallmentAmount: '1000',
    scheduleType: 'FIXED_DATES',
    startDate: start,
    installments: [],
    gracePeriodDays: 5,
    lateFeeType: 'FIXED_AMOUNT',
    lateFeeValue: '50',
    lateFeeFrequency: 'ONE_TIME',
    allowPartialPayment: true,
    allowAdvancePayment: false,
    maturityBenefitType: 'GOODS_PACKAGE',
    maturityBenefitDescription: 'Diwali crackers hamper',
    items: [
      { name: 'Crackers box A', quantity: '2', unit: 'box', unitValue: '1500' },
      { name: 'Crackers box B', quantity: '3', unit: 'box', unitValue: '1200' },
    ],
    ...over,
  };
}

describe('goods plans & subscriptions', () => {
  let h: Harness;
  let db: PrismaService;
  let sa: string;
  let t: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    db = h.app.get(PrismaService);
    sa = await platformToken(h);
    t = await provisionTenant(h, sa);
    await setTenantSettings(h, t, { requireEmailVerification: false });
  });
  afterAll(() => h.close());

  const staff = (tenant: TestTenant = t) => ({
    get: (p: string) => h.http().get(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }),
    post: (p: string, b: object = {}) => h.http().post(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }).send(b),
    put: (p: string, b: object) => h.http().put(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }).send(b),
    patch: (p: string, b: object) => h.http().patch(`${API}${p}`).set('Host', tenant.host).auth(tenant.adminToken, { type: 'bearer' }).send(b),
  });
  const asCustomer = (token: string, tenant: TestTenant = t) => ({
    get: (p: string) => h.http().get(`${API}${p}`).set('Host', tenant.host).auth(token, { type: 'bearer' }),
    post: (p: string, b: object = {}) => h.http().post(`${API}${p}`).set('Host', tenant.host).auth(token, { type: 'bearer' }).send(b),
  });

  async function publishedPlan(over: Record<string, unknown> = {}, tenant: TestTenant = t, name = uniq('Plan')) {
    const created = await staff(tenant).post('/goods-plans', { planName: name, category: 'Crackers', config: cfg(over) });
    if (created.status !== 201) throw new Error(`create plan: ${JSON.stringify(created.body)}`);
    const pub = await staff(tenant).post(`/goods-plans/${created.body.id}/publish`);
    if (pub.status !== 200) throw new Error(`publish: ${JSON.stringify(pub.body)}`);
    return { id: created.body.id as string, versionId: pub.body.publishedVersionId as string };
  }

  async function newCustomer(tenant: TestTenant = t, overrides: Record<string, unknown> = {}) {
    const r = await registerCustomer(h, tenant.host, overrides);
    if (!r.body.session) throw new Error(`register: ${JSON.stringify(r.body)}`);
    const c = await h.owner.customer.findFirstOrThrow({ where: { email: r.body.email } });
    return { id: c.id, email: r.body.email as string, token: r.body.session.accessToken as string };
  }

  // ---------------------------------------------------------------- plan builder

  describe('plan builder', () => {
    it('creates a draft with an irregular custom schedule and publishes it', async () => {
      const config = cfg({
        installmentFrequency: 'CUSTOM', installmentCount: 4, totalValue: '4000', durationValue: 4,
        installments: [
          { dueDate: addDays(TODAY(), 30), amount: '500' },
          { dueDate: addDays(TODAY(), 45), amount: '1000' },
          { dueDate: addDays(TODAY(), 61), amount: '1500' },
          { dueDate: addDays(TODAY(), 104), amount: '1000' },
        ],
      });
      const created = await staff().post('/goods-plans', { planName: 'Festival Saver', config });
      expect(created.status).toBe(201);
      expect(created.body.evaluation.valid).toBe(true);
      const plan = await staff().get(`/goods-plans/${created.body.id}`);
      expect(plan.body).toMatchObject({ status: 'DRAFT', published: null });
      expect(plan.body.draft.evaluation.schedule.map((r: { amount: string }) => r.amount)).toEqual(['500.00', '1000.00', '1500.00', '1000.00']);

      expect((await staff().post(`/goods-plans/${created.body.id}/publish`)).status).toBe(200);
      const after = await staff().get(`/goods-plans/${created.body.id}`);
      expect(after.body).toMatchObject({ status: 'ACTIVE', draft: null, published: { versionNumber: 1, status: 'PUBLISHED' } });
    });

    it('drafts may be incomplete, but publishing refuses totals that do not reconcile', async () => {
      const created = await staff().post('/goods-plans', { planName: 'Bad totals', config: cfg({ totalValue: '12500' }) });
      expect(created.status).toBe(201);
      const pub = await staff().post(`/goods-plans/${created.body.id}/publish`);
      expect(pub.status).toBe(400);
      expect(pub.body.code).toBe('plan_invalid');
      expect(pub.body.details.issues.map((i: { code: string }) => i.code)).toContain('total_mismatch');
    });

    it('keeps one set of master terms for the business, separate from branding and other settings', async () => {
      expect((await staff().get('/goods-plans/master-terms')).body).toEqual({ en: [], ta: [] });
      const saved = await staff().put('/goods-plans/master-terms', { en: [' Pay by the 5th. ', '', 'No refunds.'], ta: ['5ஆம் தேதிக்குள் செலுத்தவும்.'] });
      expect(saved.status).toBe(200);
      expect(saved.body).toEqual({ en: ['Pay by the 5th.', 'No refunds.'], ta: ['5ஆம் தேதிக்குள் செலுத்தவும்.'] });
      expect((await staff().get('/goods-plans/master-terms')).body).toEqual(saved.body);
      // Other settings are untouched.
      expect((await staff().get('/tenant/settings')).body.requireEmailVerification).toBe(false);
      expect((await staff().put('/goods-plans/master-terms', { en: ['x'.repeat(501)], ta: [] })).status).toBe(400);
      expect(await h.owner.auditLog.count({ where: { tenantId: t.id, action: 'plan.master_terms.update' } })).toBe(1);

      // The previously added plan's terms become the master for the next plan.
      const terms = { en: ['Bring your card when paying.'], ta: ['செலுத்தும்போது அட்டையைக் கொண்டு வரவும்.'] };
      const created = await staff().post('/goods-plans', { planName: uniq('Terms plan'), config: cfg({ termsAndConditions: terms }) });
      expect(created.status).toBe(201);
      expect((await staff().get('/goods-plans/master-terms')).body).toEqual(terms);
      // A plan without terms leaves the master alone.
      await staff().post('/goods-plans', { planName: uniq('No terms'), config: cfg({ termsAndConditions: { en: [], ta: [] } }) });
      expect((await staff().get('/goods-plans/master-terms')).body).toEqual(terms);
      // Saving a draft with edited terms updates the master too.
      const edited = { en: ['Updated term.'], ta: [] };
      expect((await staff().put(`/goods-plans/${created.body.id}/versions/${created.body.draftVersionId}`, { config: cfg({ termsAndConditions: edited }) })).status).toBe(200);
      expect((await staff().get('/goods-plans/master-terms')).body).toEqual(edited);
    });

    it('with no master saved yet, the latest plan with terms stands in', async () => {
      const t2 = await provisionTenant(h, sa);
      const terms = { en: ['Old plan term.'], ta: [] };
      await h.owner.tenantSettings.update({ where: { tenantId: t2.id }, data: { settingsJson: {} } });
      await staff(t2).post('/goods-plans', { planName: uniq('Old'), config: cfg({ termsAndConditions: terms }) });
      await h.owner.tenantSettings.update({ where: { tenantId: t2.id }, data: { settingsJson: {} } }); // as before this feature
      expect((await staff(t2).get('/goods-plans/master-terms')).body).toEqual(terms);
    });

    it('refuses to store a structurally impossible schedule', async () => {
      const r = await staff().post('/goods-plans', { planName: 'Broken', config: cfg({ installmentFrequency: 'CUSTOM', installmentCount: 3, installments: [{ dueDate: TODAY() }] }) });
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('plan_incomplete');
    });

    it('previews a schedule from an enrollment date without storing anything', async () => {
      const before = await h.owner.planVersion.count();
      const r = await staff().post('/goods-plans/preview-schedule', {
        config: cfg({ scheduleType: 'FROM_ENROLLMENT', startDate: null, installmentFrequency: 'WEEKLY', durationUnit: 'WEEKS', durationValue: 8, installmentCount: 8, totalValue: '4000', defaultInstallmentAmount: '500' }),
        anchorDate: '2027-06-10',
      });
      expect(r.status).toBe(200);
      expect(r.body.schedule.slice(0, 2).map((x: { dueDate: string }) => x.dueDate)).toEqual(['2027-06-10', '2027-06-17']);
      expect(await h.owner.planVersion.count()).toBe(before);
    });

    it('versioning: edits create a new version; publishing retires the old one', async () => {
      const p = await publishedPlan();
      const draft = await staff().post(`/goods-plans/${p.id}/versions`);
      expect(draft.status).toBe(201);
      expect(draft.body).toMatchObject({ versionNumber: 2, status: 'DRAFT' });
      expect((await staff().post(`/goods-plans/${p.id}/versions`)).body.code).toBe('draft_exists');

      const edited = await staff().put(`/goods-plans/${p.id}/versions/${draft.body.id}`, { config: cfg({ totalValue: '14400', defaultInstallmentAmount: '1200' }) });
      expect(edited.status).toBe(200);
      expect((await staff().put(`/goods-plans/${p.id}/versions/${p.versionId}`, { config: cfg() })).body.code).toBe('version_immutable');

      expect((await staff().post(`/goods-plans/${p.id}/publish`)).status).toBe(200);
      const v = await staff().get(`/goods-plans/${p.id}`);
      expect(v.body.published.versionNumber).toBe(2);
      expect(v.body.versions.map((x: { versionNumber: number; status: string }) => [x.versionNumber, x.status])).toEqual([[2, 'PUBLISHED'], [1, 'RETIRED']]);
    });
  });

  describe('plan management: stats, pause and delete', () => {
    it('lists per-plan subscription stats and whether the plan can be deleted', async () => {
      const used = await publishedPlan();
      const unused = await publishedPlan();
      const c = await newCustomer();
      await asCustomer(c.token).post('/customer/subscriptions', { planId: used.id, acceptTerms: true });
      const list = (await staff().get('/goods-plans')).body as { id: string; canDelete: boolean; subscriptions: { total: number; pending: number; byStatus: Record<string, number> } }[];
      expect(list.find((x) => x.id === used.id)).toMatchObject({ canDelete: false, subscriptions: { total: 1, pending: 1, byStatus: { PENDING_APPROVAL: 1 } } });
      expect(list.find((x) => x.id === unused.id)).toMatchObject({ canDelete: true, subscriptions: { total: 0, byStatus: {} } });
      expect((await staff().get(`/goods-plans/${used.id}`)).body).toMatchObject({ canDelete: false, subscriptions: { total: 1 } });
    });

    it('staff enrollment shows up as a chit plan on the customer list (rejected applications do not)', async () => {
      const kept = await publishedPlan();
      const dropped = await publishedPlan();
      const c = await newCustomer();
      const e = await staff().post('/subscriptions', { customerId: c.id, planId: kept.id, idempotencyKey: uniq('k') });
      expect(e.status).toBe(201);
      expect(e.body.status).toBe('ACTIVE');
      const app = await asCustomer(c.token).post('/customer/subscriptions', { planId: dropped.id, acceptTerms: true });
      await staff().post(`/subscriptions/${app.body.id}/reject`, { reason: 'not eligible' });
      const list = await staff().get(`/customers?search=${encodeURIComponent(c.email)}`);
      const row = list.body.items.find((x: { id: string }) => x.id === c.id);
      expect(row.plans).toEqual([expect.objectContaining({ planId: kept.id, status: 'ACTIVE', subscriptionNumber: e.body.subscriptionNumber })]);
    });

    it('pausing hides a plan from customers; resuming brings it back', async () => {
      const p = await publishedPlan();
      const ids = async () => ((await h.http().get(`${API}/public/tenant/goods-plans`).set('Host', t.host)).body as { id: string }[]).map((x) => x.id);
      expect((await staff().patch(`/goods-plans/${p.id}/status`, { status: 'PAUSED' })).status).toBe(200);
      expect(await ids()).not.toContain(p.id);
      expect((await staff().patch(`/goods-plans/${p.id}/status`, { status: 'ACTIVE' })).status).toBe(200);
      expect(await ids()).toContain(p.id);
    });

    it('deletes a plan nobody joined - published, retired and draft versions included - and audits it', async () => {
      const p = await publishedPlan();
      await staff().post(`/goods-plans/${p.id}/versions`, {});
      await staff().post(`/goods-plans/${p.id}/publish`); // v1 retired, v2 published
      await staff().post(`/goods-plans/${p.id}/versions`, {}); // v3 draft
      const r = await h.http().delete(`${API}/goods-plans/${p.id}`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
      expect(r.status).toBe(200);
      expect((await staff().get(`/goods-plans/${p.id}`)).status).toBe(404);
      expect(await h.owner.planVersion.count({ where: { planId: p.id } })).toBe(0);
      expect(await h.owner.auditLog.count({ where: { action: 'plan.delete', entityId: p.id } })).toBe(1);
    });

    it('refuses to delete a plan with any subscription, and the database refuses too', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      const sub = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      await staff().post(`/subscriptions/${sub.body.id}/reject`, { reason: 'test' });
      const r = await h.http().delete(`${API}/goods-plans/${p.id}`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('plan_has_subscriptions');
      // Bypassing the service check still fails at the database.
      await expect(
        db.withTenant(t.id, async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.deleting_plan_id', ${p.id}, true)`;
          await tx.planVersion.delete({ where: { id: p.versionId } });
        }),
      ).rejects.toThrow(/has subscriptions|foreign key/i);
    });
  });

  describe('database immutability', () => {
    it('published versions, their rules and items cannot be changed or deleted - even by the app role', async () => {
      const p = await publishedPlan();
      await expect(db.withTenant(t.id, (tx) => tx.planVersion.update({ where: { id: p.versionId }, data: { totalValue: '1' } }))).rejects.toThrow(/immutable/i);
      await expect(db.withTenant(t.id, (tx) => tx.planInstallmentRule.updateMany({ where: { planVersionId: p.versionId }, data: { amount: '1' } }))).rejects.toThrow(/cannot change/i);
      await expect(db.withTenant(t.id, (tx) => tx.planItem.deleteMany({ where: { planVersionId: p.versionId } }))).rejects.toThrow(/cannot change/i);
      await expect(db.withTenant(t.id, (tx) => tx.planVersion.delete({ where: { id: p.versionId } }))).rejects.toThrow(/cannot be deleted/i);
    });

    it('subscription terms and goods snapshots are insert-only; installment schedules are frozen', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      const sub = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      await expect(db.withTenant(t.id, (tx) => tx.subscriptionTerms.updateMany({ where: { subscriptionId: sub.body.id }, data: { agreedTotalValue: '1' } }))).rejects.toThrow(/permission denied/i);
      await expect(db.withTenant(t.id, (tx) => tx.subscriptionItem.deleteMany({ where: { subscriptionId: sub.body.id } }))).rejects.toThrow(/permission denied/i);
      await expect(db.withTenant(t.id, (tx) => tx.installment.updateMany({ where: { subscriptionId: sub.body.id }, data: { amountDue: '1' } }))).rejects.toThrow(/immutable/i);
      await expect(db.withTenant(t.id, (tx) => tx.subscription.deleteMany({ where: { id: sub.body.id } }))).rejects.toThrow(/permission denied/i);
    });
  });

  // ---------------------------------------------------------------- public catalogue & applying

  describe('customer self-service', () => {
    it('lists only plans that are published, active and open for enrollment', async () => {
      const open = await publishedPlan({}, t, 'Open plan');
      const paused = await publishedPlan({}, t, 'Paused plan');
      await staff().patch(`/goods-plans/${paused.id}/status`, { status: 'PAUSED' });
      const closed = await publishedPlan({ enrollmentDeadline: addDays(TODAY(), -1), enrollmentStartDate: addDays(TODAY(), -10) }, t, 'Closed plan');
      const draftOnly = await staff().post('/goods-plans', { planName: 'Draft only', config: cfg() });

      const r = await h.http().get(`${API}/public/tenant/goods-plans`).set('Host', t.host);
      const ids = r.body.map((p: { id: string }) => p.id);
      expect(ids).toContain(open.id);
      expect(ids).not.toContain(paused.id);
      expect(ids).not.toContain(closed.id);
      expect(ids).not.toContain(draftOnly.body.id);
      const card = r.body.find((p: { id: string }) => p.id === open.id);
      expect(card).toMatchObject({ totalValue: '12000.00', installmentCount: 12, defaultInstallmentAmount: '1000.00', goodsValue: '6600.00' });

      const detail = await h.http().get(`${API}/public/tenant/goods-plans/${open.id}`).set('Host', t.host);
      expect(detail.body.schedule).toHaveLength(12);
      expect((await h.http().get(`${API}/public/tenant/goods-plans/${paused.id}`).set('Host', t.host)).status).toBe(404);
    });

    it('applying creates a PENDING_APPROVAL subscription with frozen terms, goods snapshot and explicit installments', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      expect((await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: false })).status).toBe(400);
      const r = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'PENDING_APPROVAL', source: 'CUSTOMER_PORTAL', agreedTotalValue: '12000.00' });
      expect(r.body.subscriptionNumber).toMatch(/^SUB-\d{6}$/);
      expect(r.body.installments).toHaveLength(12);
      expect(r.body.installments[0]).toMatchObject({ installmentNumber: 1, amountDue: '1000.00', amountPaid: '0.00', status: 'UPCOMING' });
      expect(r.body.items.map((i: { name: string }) => i.name)).toEqual(['Crackers box A', 'Crackers box B']);
      expect(r.body.terms.config.lateFeeValue).toBe('50.00');
      const row = await h.owner.subscription.findUniqueOrThrow({ where: { id: r.body.id } });
      expect(row.termsAcceptedAt).not.toBeNull();
    });

    it('chit plans: the bonus and final chit value are stored, shown on the card and frozen into the subscription', async () => {
      const chit = { maturityBenefitType: 'FIXED_GOODS_VALUE', items: [], maturityBenefitDescription: 'Gold worth the chit value' };
      const p = await publishedPlan({ ...chit, bonusType: 'EMI_COUNT', bonusValue: '2' });
      const detail = await staff().get(`/goods-plans/${p.id}`);
      expect(detail.body.published.config).toMatchObject({ bonusType: 'EMI_COUNT', bonusValue: '2' });
      expect(detail.body.published.evaluation).toMatchObject({ scheduledTotal: '12000.00', bonusAmount: '2000.00', maturityValue: '14000.00' });

      const cards = await h.http().get(`${API}/public/tenant/goods-plans`).set('Host', t.host);
      expect(cards.body.find((x: { id: string }) => x.id === p.id)).toMatchObject({ bonusType: 'EMI_COUNT', bonusAmount: '2000.00', maturityValue: '14000.00' });

      const c = await newCustomer();
      const r = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ agreedTotalValue: '12000.00', terms: { bonusAmount: '2000.00', maturityValue: '14000.00' } });

      const pct = await publishedPlan({ ...chit, bonusType: 'PERCENTAGE', bonusValue: '5' });
      const pd = await staff().get(`/goods-plans/${pct.id}`);
      expect(pd.body.published.evaluation).toMatchObject({ bonusAmount: '600.00', maturityValue: '12600.00' });

      const bad = await staff().post('/goods-plans', { planName: uniq('Bad'), config: cfg({ ...chit, bonusType: 'PERCENTAGE', bonusValue: '150' }) });
      expect(bad.status).toBe(400);
    });

    it('self sign-ups are active immediately when the business turns on instant enrollment', async () => {
      const t2 = await provisionTenant(h, sa);
      await setTenantSettings(h, t2, { requireEmailVerification: false, autoApproveApplications: true });
      const branding = await h.http().get(`${API}/public/tenant/branding`).set('Host', t2.host);
      expect(branding.body.registration.instantEnrollment).toBe(true);
      const p = await publishedPlan({}, t2);
      const c = await newCustomer(t2);
      const r = await asCustomer(c.token, t2).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'ACTIVE', source: 'CUSTOMER_PORTAL' });
      expect(r.body.activationDate).not.toBeNull();
      // ...but never for an account that still awaits approval.
      await setTenantSettings(h, t2, { requireCustomerApproval: true });
      const pending = await newCustomer(t2);
      const r2 = await asCustomer(pending.token, t2).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(r2.body.status).toBe('PENDING_APPROVAL');
    });

    it('existing subscriptions keep their terms when the plan changes (Phase 4 completion criterion)', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      const before = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });

      const draft = await staff().post(`/goods-plans/${p.id}/versions`);
      await staff().put(`/goods-plans/${p.id}/versions/${draft.body.id}`, { config: cfg({ totalValue: '18000', defaultInstallmentAmount: '1500', items: [{ name: 'Mega box', quantity: '1', unit: 'box' }] }) });
      await staff().post(`/goods-plans/${p.id}/publish`);

      const old = await asCustomer(c.token).get(`/customer/subscriptions/${before.body.id}`);
      expect(old.body.agreedTotalValue).toBe('12000.00');
      expect(old.body.installments.every((i: { amountDue: string }) => i.amountDue === '1000.00')).toBe(true);
      expect(old.body.items.map((i: { name: string }) => i.name)).toEqual(['Crackers box A', 'Crackers box B']);
      expect(old.body.plan.versionNumber).toBe(1);

      // One open plan per customer, so a new joiner gets the new version.
      const c2 = await newCustomer();
      const fresh = await asCustomer(c2.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(fresh.body).toMatchObject({ agreedTotalValue: '18000.00', plan: { versionNumber: 2 } });
      expect(fresh.body.items.map((i: { name: string }) => i.name)).toEqual(['Mega box']);
    });

    it('a retried request with the same key never creates a second subscription', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      const key = `apply-${uniq('k')}`;
      const a = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true, idempotencyKey: key });
      const b = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true, idempotencyKey: key });
      expect(b.body.id).toBe(a.body.id);
      expect(await h.owner.subscription.count({ where: { customerId: c.id } })).toBe(1);
    });

    it('refuses closed, paused and draft plans', async () => {
      const c = await newCustomer();
      const paused = await publishedPlan();
      await staff().patch(`/goods-plans/${paused.id}/status`, { status: 'PAUSED' });
      expect((await asCustomer(c.token).post('/customer/subscriptions', { planId: paused.id, acceptTerms: true })).body.code).toBe('plan_closed');
      const closed = await publishedPlan({ enrollmentStartDate: addDays(TODAY(), 5) });
      expect((await asCustomer(c.token).post('/customer/subscriptions', { planId: closed.id, acceptTerms: true })).body.code).toBe('enrollment_closed');
    });

    it('requires a verified email when the business requires verification', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      await setTenantSettings(h, t, { requireEmailVerification: true });
      try {
        const r = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
        expect(r.status).toBe(403);
        expect(r.body.code).toBe('email_not_verified');
      } finally {
        await setTenantSettings(h, t, { requireEmailVerification: false });
      }
    });

    it('customers only see and act on their own subscriptions', async () => {
      const p = await publishedPlan();
      const a = await newCustomer();
      const b = await newCustomer();
      const subA = await asCustomer(a.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect((await asCustomer(b.token).get(`/customer/subscriptions/${subA.body.id}`)).status).toBe(404);
      expect((await asCustomer(b.token).post(`/customer/subscriptions/${subA.body.id}/withdraw`)).status).toBe(404);
      expect((await asCustomer(b.token).get('/customer/subscriptions')).body.items).toHaveLength(0);
      expect((await asCustomer(a.token).get('/subscriptions')).status).toBe(403);
      // The owner can withdraw a pending application.
      expect((await asCustomer(a.token).post(`/customer/subscriptions/${subA.body.id}/withdraw`)).body.status).toBe('CANCELLED');
    });
  });

  // ---------------------------------------------------------------- staff workflow

  describe('approval workflow', () => {
    it('a subscription can only be approved once the customer is approved', async () => {
      const t2 = await provisionTenant(h, sa);
      await setTenantSettings(h, t2, { requireEmailVerification: false, requireCustomerApproval: true });
      const p = await publishedPlan({}, t2);
      const c = await newCustomer(t2);
      const sub = await asCustomer(c.token, t2).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(sub.body.status).toBe('PENDING_APPROVAL');

      const early = await staff(t2).post(`/subscriptions/${sub.body.id}/approve`);
      expect(early.status).toBe(400);
      expect(early.body.code).toBe('customer_not_active');

      await staff(t2).post(`/customers/${c.id}/approve`);
      const ok = await staff(t2).post(`/subscriptions/${sub.body.id}/approve`);
      expect(ok.body).toMatchObject({ status: 'ACTIVE', activationDate: TODAY() });
      expect((await staff(t2).post(`/subscriptions/${sub.body.id}/approve`)).body.code).toBe('invalid_transition');
    });

    it('reject and cancel are recorded with reasons', async () => {
      const p = await publishedPlan();
      const c = await newCustomer();
      const s1 = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect((await staff().post(`/subscriptions/${s1.body.id}/reject`, { reason: 'Duplicate application' })).body).toMatchObject({ status: 'REJECTED', statusReason: 'Duplicate application' });
      // A rejected application no longer counts as the customer's plan: they can apply again.
      const s2 = await asCustomer(c.token).post('/customer/subscriptions', { planId: p.id, acceptTerms: true });
      expect(s2.status).toBe(201);
      await staff().post(`/subscriptions/${s2.body.id}/approve`);
      expect((await staff().post(`/subscriptions/${s2.body.id}/cancel`, { reason: 'Customer moved away' })).body.status).toBe('CANCELLED');
      const audit = await h.owner.auditLog.findMany({ where: { tenantId: t.id, entityId: { in: [s1.body.id, s2.body.id] } }, orderBy: { createdAt: 'asc' } });
      expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['subscription.create', 'subscription.reject', 'subscription.approve', 'subscription.cancel']));
    });

    it('staff enrollment is active immediately and anchors "from enrollment" schedules on the chosen date', async () => {
      const p = await publishedPlan({ scheduleType: 'FROM_ENROLLMENT', startDate: null });
      const c = await newCustomer();
      const start = addDays(TODAY(), 3);
      const r = await staff().post('/subscriptions', { customerId: c.id, planId: p.id, startDate: start });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'ACTIVE', source: 'STAFF', startDate: start });
      expect(r.body.installments.slice(0, 2).map((i: { dueDate: string }) => i.dueDate)).toEqual([start, addMonths(start, 1)]);
    });

    it('derives installment status from due date and grace period', async () => {
      const start = addDays(TODAY(), -40);
      const p = await publishedPlan({ startDate: start, installmentCount: 3, durationValue: 3, totalValue: '3000', gracePeriodDays: 5 });
      // FIXED plan whose first dates are already behind us: allow late enrollment.
      const c = await newCustomer();
      const r = await staff().post('/subscriptions', { customerId: c.id, planId: p.id });
      const statuses = r.body.installments.map((i: { status: string }) => i.status);
      expect(statuses[0]).toBe('OVERDUE');
      expect(statuses[2]).toBe('UPCOMING');
      expect(r.body.summary.overdueCount).toBeGreaterThanOrEqual(1);
      expect(r.body.summary.nextInstallment.installmentNumber).toBe(1);
    });
  });

  describe('subscription list filters', () => {
    let t3: TestTenant;
    let planA: string;
    let planB: string;
    beforeAll(async () => {
      t3 = await provisionTenant(h, sa);
      await setTenantSettings(h, t3, { requireEmailVerification: false });
      planA = (await publishedPlan({}, t3, 'Plan A')).id;
      planB = (await publishedPlan({}, t3, 'Plan B')).id;
      const c1 = await newCustomer(t3, { name: 'Ravi Kumar', mobileNumber: '+91 98765 43210' });
      const c2 = await newCustomer(t3, { name: 'Sita Devi', mobileNumber: '9123456789' });
      await asCustomer(c1.token, t3).post('/customer/subscriptions', { planId: planA, acceptTerms: true });
      const s2 = await asCustomer(c2.token, t3).post('/customer/subscriptions', { planId: planB, acceptTerms: true });
      await staff(t3).post(`/subscriptions/${s2.body.id}/approve`);
      // Backdate one application to last year to exercise date filters.
      const lastYear = Number(TODAY().slice(0, 4)) - 1;
      await h.owner.subscription.update({ where: { id: s2.body.id }, data: { applicationDate: new Date(`${lastYear}-03-15T00:00:00Z`) } });
    });

    const list = (q: Record<string, string | number>) =>
      staff(t3).get(`/subscriptions?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)] as [string, string]))}`);

    it('filters by status and plan', async () => {
      expect((await list({ status: 'PENDING_APPROVAL' })).body.items.map((s: { customer: { name: string } }) => s.customer.name)).toEqual(['Ravi Kumar']);
      expect((await list({ status: 'ACTIVE' })).body.items.map((s: { customer: { name: string } }) => s.customer.name)).toEqual(['Sita Devi']);
      expect((await list({ planId: planA })).body.total).toBe(1);
    });

    it('finds customers by phone however it is typed', async () => {
      for (const q of ['98765 43210', '9876543210', '+91-98765-43210', '43210']) {
        const r = await list({ search: q });
        expect(r.body.items.map((s: { customer: { name: string } }) => s.customer.name)).toEqual(['Ravi Kumar']);
      }
      expect((await list({ search: 'sita' })).body.total).toBe(1);
    });

    it('filters by month & year, year, and date range', async () => {
      const [y, m] = TODAY().split('-').map(Number);
      expect((await list({ month: m!, year: y! })).body.items.map((s: { customer: { name: string } }) => s.customer.name)).toEqual(['Ravi Kumar']);
      expect((await list({ month: 3, year: y! - 1 })).body.items.map((s: { customer: { name: string } }) => s.customer.name)).toEqual(['Sita Devi']);
      expect((await list({ year: y! - 1 })).body.total).toBe(1);
      expect((await list({ from: TODAY(), to: TODAY() })).body.total).toBe(1);
      expect((await list({ month: 3 })).status).toBe(400);
    });

    it('reports stats', async () => {
      const s = await staff(t3).get('/subscriptions/stats');
      expect(s.body.byStatus).toMatchObject({ PENDING_APPROVAL: 1, ACTIVE: 1 });
      expect(s.body.activeContractValue).toBe('12000.00');
    });

    it('customer list supports month & year on registration date', async () => {
      const [y, m] = TODAY().split('-').map(Number);
      const r = await staff(t3).get(`/customers?month=${m}&year=${y}`);
      expect(r.body.total).toBe(2);
      expect((await staff(t3).get(`/customers?year=${y! - 1}`)).body.total).toBe(0);
    });
  });

  describe('tenant isolation', () => {
    it("another business can't see, publish or subscribe to this business's plans", async () => {
      const other = await provisionTenant(h, sa);
      await setTenantSettings(h, other, { requireEmailVerification: false });
      const p = await publishedPlan();
      expect((await staff(other).get(`/goods-plans/${p.id}`)).status).toBe(404);
      expect((await staff(other).post(`/goods-plans/${p.id}/publish`)).status).toBe(404);
      expect((await h.http().get(`${API}/public/tenant/goods-plans/${p.id}`).set('Host', other.host)).status).toBe(404);
      const c = await newCustomer(other);
      expect((await asCustomer(c.token, other).post('/customer/subscriptions', { planId: p.id, acceptTerms: true })).status).toBe(404);
      expect((await staff(other).get('/subscriptions')).body.total).toBe(0);
    });

    it('composite foreign keys reject a subscription pointing at another tenant\'s plan', async () => {
      const other = await provisionTenant(h, sa);
      await setTenantSettings(h, other, { requireEmailVerification: false });
      const p = await publishedPlan();
      const c = await newCustomer(other);
      await expect(
        h.owner.$executeRaw`INSERT INTO subscriptions (tenant_id, subscription_number, customer_id, plan_id, plan_version_id, status, source, application_date, start_date, maturity_date, updated_at)
          VALUES (${other.id}::uuid, 'SUB-X', ${c.id}::uuid, ${p.id}::uuid, ${p.versionId}::uuid, 'ACTIVE', 'STAFF', now(), now(), now(), now())`,
      ).rejects.toThrow(/foreign key/i);
    });

    it('customer login still works after plans exist (smoke)', async () => {
      const c = await newCustomer();
      expect((await customerLogin(h, t.host, c.email, CUSTOMER_PASSWORD)).status).toBe(200);
    });
  });
});
