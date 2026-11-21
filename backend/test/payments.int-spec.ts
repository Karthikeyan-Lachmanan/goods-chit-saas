import { addDays, addMonths, todayIn } from '../src/common/utils/dates';
import { PrismaService } from '../src/database/prisma.service';
import { addStaff, API, createHarness, Harness, platformToken, provisionTenant, setTenantSettings, TestTenant, uniq, uniqueMobile } from './helpers/harness';

const TODAY = () => todayIn('Asia/Kolkata');

/** A 3-month chit, ₹1,000 a month, first EMI in the past so it is already due. */
function chit(over: Record<string, unknown> = {}) {
  return {
    totalValue: '3000', durationValue: 3, durationUnit: 'MONTHS', installmentFrequency: 'MONTHLY', installmentCount: 3,
    defaultInstallmentAmount: '1000', scheduleType: 'FIXED_DATES', startDate: addMonths(TODAY(), -1), installments: [],
    gracePeriodDays: 5, lateFeeType: 'NONE', allowPartialPayment: false, allowAdvancePayment: true,
    maturityBenefitType: 'FIXED_GOODS_VALUE', maturityBenefitDescription: 'Crackers worth the chit value', items: [],
    bonusType: 'EMI_COUNT', bonusValue: '1', ...over,
  };
}

describe('manual payments (one EMI per payment)', () => {
  let h: Harness;
  let db: PrismaService;
  let sa: string;
  let t: TestTenant;

  beforeAll(async () => {
    h = await createHarness();
    db = h.app.get(PrismaService);
    sa = await platformToken(h);
    t = await provisionTenant(h, sa);
  });
  afterAll(() => h.close());

  const as = (token: string, tenant: TestTenant = t) => ({
    get: (p: string) => h.http().get(`${API}${p}`).set('Host', tenant.host).auth(token, { type: 'bearer' }),
    post: (p: string, b: object = {}) => h.http().post(`${API}${p}`).set('Host', tenant.host).auth(token, { type: 'bearer' }).send(b),
  });
  const admin = (tenant: TestTenant = t) => as(tenant.adminToken, tenant);

  /** Published plan + an ACTIVE member enrolled by staff. Returns ids and the 3 installments. */
  async function member(tenant: TestTenant = t, over: Record<string, unknown> = {}) {
    const plan = await admin(tenant).post('/goods-plans', { planName: uniq('Chit'), config: chit(over) });
    await admin(tenant).post(`/goods-plans/${plan.body.id}/publish`);
    const c = await admin(tenant).post('/customers', { name: 'Murugan', mobileNumber: uniqueMobile() });
    const s = await admin(tenant).post('/subscriptions', { customerId: c.body.id, planId: plan.body.id, idempotencyKey: uniq('k') });
    expect(s.body.status).toBe('ACTIVE');
    return { planId: plan.body.id as string, customerId: c.body.id as string, sub: s.body as { id: string; installments: { id: string; installmentNumber: number }[] } };
  }
  const pay = (sub: { id: string }, installmentId: string, over: Record<string, unknown> = {}, token = t.adminToken) =>
    as(token).post('/payments', { subscriptionId: sub.id, installmentId, mode: 'CASH', paidOn: TODAY(), idempotencyKey: uniq('pay'), ...over });

  it('lists the next payable EMI and pays it immediately when verification is off', async () => {
    const { sub } = await member();
    const col = await admin().get('/payments/collectable');
    const row = col.body.items.find((x: { subscriptionId: string }) => x.subscriptionId === sub.id);
    expect(row.next).toMatchObject({ installmentNumber: 1, amount: '1000.00' });

    const p = await pay(sub, sub.installments[0]!.id, { mode: 'UPI', reference: 'UPI-12345' });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ status: 'VERIFIED', amount: '1000.00', mode: 'UPI', reference: 'UPI-12345', installment: { installmentNumber: 1 } });
    expect(p.body.paymentNumber).toMatch(/^PAY-\d{6}$/);

    const detail = await admin().get(`/subscriptions/${sub.id}`);
    expect(detail.body.installments[0]).toMatchObject({ amountPaid: '1000.00', status: 'PAID' });
    expect(detail.body.summary.installmentsPaid).toBe(1);

    const summary = await admin().get('/payments/summary');
    expect(Number(summary.body.collectedToday.amount)).toBeGreaterThanOrEqual(1000);
  });

  it('settles several EMIs in one go, including future months, always in order', async () => {
    // EMIs fall last month, this month, next month, +2 and +3 months.
    const { sub } = await member(t, { totalValue: '5000', durationValue: 5, installmentCount: 5 });
    const ids = sub.installments.map((i) => i.id);
    const col = await admin().get(`/payments/collectable?subscriptionId=${sub.id}`);
    expect(col.body.items[0].payable.map((x: { installmentNumber: number }) => x.installmentNumber)).toEqual([1, 2, 3, 4, 5]);

    expect((await pay(sub, '', { installmentId: undefined, installmentIds: [ids[1]] })).body.code).toBe('pay_in_order');

    const key = uniq('pay');
    const r = await pay(sub, '', { installmentId: undefined, installmentIds: ids.slice(0, 3), idempotencyKey: key });
    expect(r.status).toBe(201);
    expect(r.body.payments).toHaveLength(3);
    expect(r.body.totalAmount).toBe('3000.00');
    const again = await pay(sub, '', { installmentId: undefined, installmentIds: ids.slice(0, 3), idempotencyKey: key });
    expect(again.body.payments.map((p: { id: string }) => p.id)).toEqual(r.body.payments.map((p: { id: string }) => p.id));

    // Paying ahead: the remaining future EMIs (+2 and +3 months) can all be collected now.
    const after = await admin().get(`/payments/collectable?subscriptionId=${sub.id}`);
    expect(after.body.items[0].payable.map((x: { installmentNumber: number }) => x.installmentNumber)).toEqual([4, 5]);
    expect((await pay(sub, '', { installmentId: undefined, installmentIds: ids.slice(3, 5) })).status).toBe(201);
    const done = await admin().get(`/payments/collectable?subscriptionId=${sub.id}`);
    // Every EMI is paid, so the plan is complete and no longer takes payments.
    expect(done.body.items).toHaveLength(0);
  });

  it('a plan that has not started yet can be paid ahead from its first EMI', async () => {
    const { sub } = await member(t, { startDate: addMonths(TODAY(), 1), totalValue: '4000', durationValue: 4, installmentCount: 4 });
    const col = await admin().get(`/payments/collectable?subscriptionId=${sub.id}`);
    expect(col.body.items[0].payable.map((x: { installmentNumber: number }) => x.installmentNumber)).toEqual([1, 2, 3, 4]);
  });

  it('EMIs are paid in order, once, never in the future; retries are safe', async () => {
    const { sub } = await member();
    const [i1, i2, i3] = sub.installments;
    const skip = await pay(sub, i3!.id);
    expect(skip.status).toBe(400);
    expect(skip.body.code).toBe('pay_in_order');
    expect((await pay(sub, i1!.id, { paidOn: addDays(TODAY(), 1) })).body.code).toBe('paid_on_invalid');

    const key = uniq('pay');
    const a = await pay(sub, i1!.id, { idempotencyKey: key });
    const b = await pay(sub, i1!.id, { idempotencyKey: key });
    expect(b.status).toBe(201);
    expect(b.body.id).toBe(a.body.id);
    const again = await pay(sub, i1!.id);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('installment_already_paid');
    expect((await pay(sub, i2!.id)).status).toBe(201);
  });

  it('paying every EMI completes the plan; reversing reopens it and the EMI is unpaid again', async () => {
    const { sub } = await member();
    const paid = [];
    for (const i of sub.installments) paid.push((await pay(sub, i.id)).body);
    expect((await admin().get(`/subscriptions/${sub.id}`)).body.status).toBe('COMPLETED');

    expect((await admin().post(`/payments/${paid[2].id}/reverse`, {})).status).toBe(400); // reason required
    const r = await admin().post(`/payments/${paid[2].id}/reverse`, { reason: 'Cheque bounced' });
    expect(r.body).toMatchObject({ status: 'REVERSED', closedReason: 'Cheque bounced' });
    const after = await admin().get(`/subscriptions/${sub.id}`);
    expect(after.body.status).toBe('ACTIVE');
    expect(after.body.installments[2].amountPaid).toBe('0.00');
    expect((await admin().post(`/payments/${paid[2].id}/reverse`, { reason: 'again' })).status).toBe(409);
    // The EMI can be paid again.
    expect((await pay(sub, sub.installments[2]!.id)).body.status).toBe('VERIFIED');
  });

  it('with verification on, payments wait for a second person before counting', async () => {
    const t2 = await provisionTenant(h, sa);
    await setTenantSettings(h, t2, { requirePaymentVerification: true });
    const { sub } = await member(t2);
    const collector = await addStaff(h, t2, 'Staff');
    const accountant = await addStaff(h, t2, 'Tenant Admin');

    const p = await as(collector.token, t2).post('/payments', { subscriptionId: sub.id, installmentId: sub.installments[0]!.id, mode: 'CASH', paidOn: TODAY() });
    expect(p.body.status).toBe('PENDING_VERIFICATION');
    expect((await admin(t2).get(`/subscriptions/${sub.id}`)).body.installments[0].amountPaid).toBe('0.00');
    // The collector cannot verify (no permission) and nobody verifies their own payment.
    expect((await as(collector.token, t2).post(`/payments/${p.body.id}/verify`)).status).toBe(403);
    // A second payment for the same EMI is refused while one awaits verification.
    expect((await admin(t2).post('/payments', { subscriptionId: sub.id, installmentId: sub.installments[0]!.id, mode: 'CASH', paidOn: TODAY() })).status).toBe(409);

    const v = await as(accountant.token, t2).post(`/payments/${p.body.id}/verify`);
    expect(v.body).toMatchObject({ status: 'VERIFIED', verifiedBy: { name: 'Staff' } });
    expect((await admin(t2).get(`/subscriptions/${sub.id}`)).body.installments[0].amountPaid).toBe('1000.00');

    // Rejecting a pending payment frees the EMI for a new one.
    const p2 = await admin(t2).post('/payments', { subscriptionId: sub.id, installmentId: sub.installments[1]!.id, mode: 'CHEQUE', paidOn: TODAY(), reference: 'CHQ 0042' });
    const own = await admin(t2).post(`/payments/${p2.body.id}/verify`);
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('verify_own_payment');
    const rj = await as(accountant.token, t2).post(`/payments/${p2.body.id}/reject`, { reason: 'Cheque not received' });
    expect(rj.body.status).toBe('REJECTED');
    expect((await admin(t2).post('/payments', { subscriptionId: sub.id, installmentId: sub.installments[1]!.id, mode: 'CASH', paidOn: TODAY() })).status).toBe(201);

    const list = await admin(t2).get('/payments?status=REJECTED');
    expect(list.body.items.map((x: { id: string }) => x.id)).toContain(p2.body.id);
  });

  it('only running plans take payments; recorded amounts can never be edited or deleted', async () => {
    const { sub } = await member();
    const p = await pay(sub, sub.installments[0]!.id);
    await expect(db.withTenant(t.id, (tx) => tx.payment.update({ where: { id: p.body.id }, data: { amount: '1' } }))).rejects.toThrow(/cannot change/i);
    await expect(db.withTenant(t.id, (tx) => tx.payment.delete({ where: { id: p.body.id } }))).rejects.toThrow(/permission denied/i);
    await expect(db.withTenant(t.id, (tx) => tx.payment.update({ where: { id: p.body.id }, data: { status: 'PENDING_VERIFICATION' } }))).rejects.toThrow(/cannot change from/i);

    await admin().post(`/subscriptions/${sub.id}/cancel`, { reason: 'Left town' });
    const r = await pay(sub, sub.installments[1]!.id);
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('subscription_not_payable');
  });

  it("another business can't see or pay this business's subscriptions", async () => {
    const { sub } = await member();
    const t3 = await provisionTenant(h, sa);
    const r = await admin(t3).post('/payments', { subscriptionId: sub.id, installmentId: sub.installments[0]!.id, mode: 'CASH', paidOn: TODAY() });
    expect(r.status).toBe(404);
    expect((await admin(t3).get('/payments')).body.total).toBe(0);
  });
});
