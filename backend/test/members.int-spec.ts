import { addDays, addMonths, todayIn } from '../src/common/utils/dates';
import { API, createHarness, Harness, platformToken, provisionTenant, TestTenant, uniq, uniqueMobile } from './helpers/harness';

const TODAY = () => todayIn('Asia/Kolkata');
const chit = (startDate: string, months = 3) => ({
  totalValue: String(1000 * months), durationValue: months, durationUnit: 'MONTHS', installmentFrequency: 'MONTHLY', installmentCount: months,
  defaultInstallmentAmount: '1000', scheduleType: 'FIXED_DATES', startDate, installments: [], gracePeriodDays: 5, lateFeeType: 'NONE',
  allowPartialPayment: false, allowAdvancePayment: true, maturityBenefitType: 'FIXED_GOODS_VALUE', maturityBenefitDescription: 'Crackers', items: [],
  bonusType: 'EMI_COUNT', bonusValue: '1',
});

describe('members: customers with their plan for a period', () => {
  let h: Harness;
  let t: TestTenant;
  beforeAll(async () => {
    h = await createHarness();
    t = await provisionTenant(h, await platformToken(h));
  });
  afterAll(() => h.close());

  const get = (p: string) => h.http().get(`${API}${p}`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
  const post = (p: string, b: object) => h.http().post(`${API}${p}`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' }).send(b);
  async function plan(start: string) {
    const c = await post('/goods-plans', { planName: uniq('Season'), config: chit(start) });
    await post(`/goods-plans/${c.body.id}/publish`, {});
    return c.body.id as string;
  }

  it('defaults to current plans, filters by season year, and lists due EMIs, approvals and customers without a plan', async () => {
    const current = await plan(addDays(TODAY(), -5)); // EMI 1 already due, EMI 2 next month
    const a = await post('/customers', { name: 'Anbu', mobileNumber: uniqueMobile() });
    const sub = await post('/subscriptions', { customerId: a.body.id, planId: current, idempotencyKey: uniq('k') });
    const b = await post('/customers', { name: 'Bala', mobileNumber: uniqueMobile() }); // no plan

    const def = await get('/members');
    const row = def.body.items.find((x: { id: string }) => x.id === a.body.id);
    expect(def.body.period).toBe('current');
    expect(row.plan).toMatchObject({ subscriptionId: sub.body.id, status: 'ACTIVE', next: { installmentNumber: 1, amount: '1000.00' } });
    expect(def.body.items.some((x: { id: string }) => x.id === b.body.id)).toBe(false);

    const noPlan = await get('/members?view=NO_PLAN');
    expect(noPlan.body.items.some((x: { id: string }) => x.id === b.body.id)).toBe(true);
    const due = await get('/members?view=DUE');
    expect(due.body.items.some((x: { id: string }) => x.id === a.body.id)).toBe(true);

    // The plan matures in its season year.
    const season = Number(row.plan.maturityDate.slice(0, 4));
    expect((await get(`/members?period=${season}`)).body.items.some((x: { id: string }) => x.id === a.body.id)).toBe(true);
    expect((await get(`/members?period=${season - 3}`)).body.items.some((x: { id: string }) => x.id === a.body.id)).toBe(false);

    // Paying the due EMI removes the member from "due".
    await post('/payments', { subscriptionId: sub.body.id, installmentId: row.plan.next.installmentId, mode: 'CASH', paidOn: TODAY() });
    expect((await get('/members?view=DUE')).body.items.some((x: { id: string }) => x.id === a.body.id)).toBe(false);

    const stats = await get('/members/stats');
    expect(stats.body.counts.MEMBERS).toBeGreaterThanOrEqual(1);
    expect(stats.body.counts.NO_PLAN).toBeGreaterThanOrEqual(1);
    expect(stats.body.years).toContain(season);
  });

  it('a customer who repeats next season shows each year under its own year', async () => {
    const c = await post('/customers', { name: 'Chitra', mobileNumber: uniqueMobile() });
    const first = await plan(addMonths(TODAY(), -1));
    const s1 = await post('/subscriptions', { customerId: c.body.id, planId: first, idempotencyKey: uniq('k') });
    await post(`/subscriptions/${s1.body.id}/cancel`, { reason: 'Season closed' }); // stands in for a finished season
    const next = await plan(addMonths(TODAY(), 12));
    const s2 = await post('/subscriptions', { customerId: c.body.id, planId: next, idempotencyKey: uniq('k') });

    const y1 = Number(s1.body.maturityDate.slice(0, 4));
    const y2 = Number(s2.body.maturityDate.slice(0, 4));
    expect(y2).toBeGreaterThan(y1);
    const pick = async (period: string) => (await get(`/members?period=${period}&search=${encodeURIComponent(c.body.customerNumber)}`)).body.items[0];
    expect((await pick(String(y1))).plan.subscriptionId).toBe(s1.body.id);
    expect((await pick(String(y2))).plan.subscriptionId).toBe(s2.body.id);
    expect((await pick('current')).plan.subscriptionId).toBe(s2.body.id);
    expect((await pick('current')).planCount).toBe(2);
  });
});
