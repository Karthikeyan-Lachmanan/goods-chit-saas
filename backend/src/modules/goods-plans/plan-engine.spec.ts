import { addDuration, addMonths } from '../../common/utils/dates';
import { evaluatePlan, PlanConfig, splitEvenly } from './plan-engine';

const base = (over: Partial<PlanConfig> = {}): PlanConfig => ({
  totalValue: '12000',
  durationValue: 12,
  durationUnit: 'MONTHS',
  installmentFrequency: 'MONTHLY',
  installmentCount: 12,
  defaultInstallmentAmount: '1000',
  scheduleType: 'FIXED_DATES',
  startDate: '2027-01-05',
  installments: [],
  gracePeriodDays: 5,
  lateFeeType: 'NONE',
  allowPartialPayment: false,
  allowAdvancePayment: false,
  maturityBenefitType: 'GOODS_PACKAGE',
  maturityBenefitDescription: 'Festival crackers hamper',
  items: [{ name: 'Crackers box A', quantity: '2', unit: 'box', unitValue: '1500' }],
  ...over,
});

const errors = (e: ReturnType<typeof evaluatePlan>) => e.issues.filter((i) => i.level === 'error').map((i) => i.code);

describe('calendar arithmetic', () => {
  it('clamps month ends and steps from the anchor (no drift)', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29'); // leap year
    expect(addMonths('2027-01-31', 2)).toBe('2027-03-31');
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
  });
  it('handles leap-day years', () => {
    expect(addDuration('2028-02-29', 1, 'YEARS')).toBe('2029-02-28');
    expect(addDuration('2028-02-29', 4, 'YEARS')).toBe('2032-02-29');
  });
  it('adds days and weeks across month/year boundaries', () => {
    expect(addDuration('2027-12-25', 10, 'DAYS')).toBe('2028-01-04');
    expect(addDuration('2027-02-20', 2, 'WEEKS')).toBe('2027-03-06');
  });
});

describe('plan engine - durations & frequencies', () => {
  it('monthly: 12 x 1000 = 12000 on the 5th of each month', () => {
    const e = evaluatePlan(base(), '2027-01-01');
    expect(e.valid).toBe(true);
    expect(e.schedule).toHaveLength(12);
    expect(e.schedule[0]).toMatchObject({ dueDate: '2027-01-05', amount: '1000.00' });
    expect(e.schedule[11]!.dueDate).toBe('2027-12-05');
    expect(e.maturityDate).toBe('2028-01-05');
    expect(e.goodsValue).toBe('3000.00');
  });

  it('custom duration in DAYS with a custom schedule: 45 days, 3 installments', () => {
    const e = evaluatePlan(
      base({
        durationValue: 45, durationUnit: 'DAYS', installmentFrequency: 'CUSTOM', installmentCount: 3, totalValue: '3000',
        scheduleType: 'FROM_ENROLLMENT', startDate: null,
        installments: [{ offsetDays: 0 }, { offsetDays: 20 }, { offsetDays: 44 }],
      }),
      '2027-03-01',
    );
    expect(errors(e)).toEqual([]);
    expect(e.schedule.map((r) => r.dueDate)).toEqual(['2027-03-01', '2027-03-21', '2027-04-14']);
    expect(e.maturityDate).toBe('2027-04-15');
  });

  it('weekly over 8 WEEKS, from enrollment', () => {
    const e = evaluatePlan(
      base({ durationValue: 8, durationUnit: 'WEEKS', installmentFrequency: 'WEEKLY', installmentCount: 8, totalValue: '4000', defaultInstallmentAmount: '500', scheduleType: 'FROM_ENROLLMENT', startDate: null }),
      '2027-06-10',
    );
    expect(e.valid).toBe(true);
    expect(e.schedule.map((r) => r.dueDate).slice(0, 3)).toEqual(['2027-06-10', '2027-06-17', '2027-06-24']);
    expect(e.schedule[1]!.rule).toEqual({ unit: 'WEEKS', offset: 1 });
  });

  it('quarterly over 2 YEARS', () => {
    const e = evaluatePlan(
      base({ durationValue: 2, durationUnit: 'YEARS', installmentFrequency: 'QUARTERLY', installmentCount: 8, totalValue: '24000', defaultInstallmentAmount: '3000', startDate: '2027-01-31' }),
      '2027-01-01',
    );
    expect(e.valid).toBe(true);
    expect(e.schedule.map((r) => r.dueDate).slice(0, 3)).toEqual(['2027-01-31', '2027-04-30', '2027-07-31']);
    expect(e.maturityDate).toBe('2029-01-31');
  });

  it('10 MONTHS (no 12-month assumption)', () => {
    const e = evaluatePlan(base({ durationValue: 10, installmentCount: 10, totalValue: '10000' }), '2027-01-01');
    expect(e.valid).toBe(true);
    expect(e.schedule).toHaveLength(10);
  });

  it('irregular dates AND amounts (spec example: 500 / 1000 / 1500 / 1000)', () => {
    const e = evaluatePlan(
      base({
        durationValue: 3, durationUnit: 'MONTHS', installmentFrequency: 'CUSTOM', installmentCount: 4, totalValue: '4000', startDate: null,
        installments: [
          { dueDate: '2027-01-05', amount: '500' },
          { dueDate: '2027-01-20', amount: '1000' },
          { dueDate: '2027-02-05', amount: '1500' },
          { dueDate: '2027-03-20', amount: '1000' },
        ],
      }),
      '2027-01-01',
    );
    expect(errors(e)).toEqual([]);
    expect(e.schedule.map((r) => [r.dueDate, r.amount])).toEqual([
      ['2027-01-05', '500.00'], ['2027-01-20', '1000.00'], ['2027-02-05', '1500.00'], ['2027-03-20', '1000.00'],
    ]);
  });

  it('per-installment amount overrides on a regular frequency', () => {
    const e = evaluatePlan(base({ installmentCount: 3, durationValue: 3, totalValue: '3500', installments: [{ amount: '1500' }] }), '2027-01-01');
    expect(e.schedule.map((r) => r.amount)).toEqual(['1500.00', '1000.00', '1000.00']);
    expect(e.valid).toBe(true);
  });
});

describe('plan engine - validation', () => {
  it('rejects totals that do not reconcile (no total/count assumption)', () => {
    const e = evaluatePlan(base({ totalValue: '12500' }), '2027-01-01');
    expect(errors(e)).toContain('total_mismatch');
    expect(e.valid).toBe(false);
  });

  it('is decimal-safe: 3 x 333.33 + 0.01 = 1000.00 exactly', () => {
    const e = evaluatePlan(
      base({ installmentCount: 3, durationValue: 3, totalValue: '1000', defaultInstallmentAmount: '333.33', installments: [{}, {}, { amount: '333.34' }] }),
      '2027-01-01',
    );
    expect(e.scheduledTotal).toBe('1000.00');
    expect(e.valid).toBe(true);
  });

  it('custom schedules must list exactly installmentCount rows', () => {
    const e = evaluatePlan(base({ installmentFrequency: 'CUSTOM', installmentCount: 3, installments: [{ dueDate: '2027-01-01' }] }), '2027-01-01');
    expect(errors(e)).toContain('count_mismatch');
  });

  it('dates must strictly increase', () => {
    const e = evaluatePlan(
      base({ installmentFrequency: 'CUSTOM', installmentCount: 2, totalValue: '2000', installments: [{ dueDate: '2027-02-01' }, { dueDate: '2027-01-15' }] }),
      '2027-01-01',
    );
    expect(errors(e)).toContain('dates_not_increasing');
  });

  it('installments must fit inside the duration', () => {
    const e = evaluatePlan(base({ durationValue: 6 }), '2027-01-01');
    expect(errors(e)).toContain('beyond_duration');
  });

  it('rejects malformed money and negative/float-y amounts', () => {
    expect(errors(evaluatePlan(base({ defaultInstallmentAmount: '1000.005' }), '2027-01-01'))).toContain('default_amount_invalid');
    expect(errors(evaluatePlan(base({ totalValue: '-5' }), '2027-01-01'))).toContain('total_invalid');
  });

  it('validates late fee, enrollment window and benefit', () => {
    const e = evaluatePlan(
      base({ lateFeeType: 'PERCENTAGE', lateFeeValue: '150', lateFeeFrequency: 'ONE_TIME', enrollmentStartDate: '2027-02-01', enrollmentDeadline: '2027-01-01', items: [], maturityBenefitDescription: '' }),
      '2027-01-01',
    );
    expect(errors(e)).toEqual(expect.arrayContaining(['late_fee_invalid', 'enrollment_window_invalid', 'items_required', 'benefit_description_required']));
  });

  it('warns when late joiners would start with installments already due', () => {
    const e = evaluatePlan(base({ enrollmentDeadline: '2027-03-01' }), '2027-01-01');
    expect(e.issues.find((i) => i.code === 'late_joiners')?.level).toBe('warning');
    expect(e.valid).toBe(true);
  });
});

describe('splitEvenly', () => {
  it('puts the rounding remainder on the last installment', () => {
    expect(splitEvenly('1000', 3)).toEqual(['333.33', '333.33', '333.34']);
    expect(splitEvenly('12000', 12).every((a) => a === '1000.00')).toBe(true);
  });
});

describe('plan engine - bonus and final chit value', () => {
  const chit = (over: Partial<PlanConfig> = {}) =>
    base({ maturityBenefitType: 'FIXED_GOODS_VALUE', items: [], maturityBenefitDescription: 'Gold coin of the final value', ...over });

  it('EMI bonus: 12 x 1000 + 2 bonus EMIs = 14000', () => {
    const e = evaluatePlan(chit({ bonusType: 'EMI_COUNT', bonusValue: '2' }), '2027-01-01');
    expect(e.valid).toBe(true);
    expect(e.scheduledTotal).toBe('12000.00');
    expect(e.bonusAmount).toBe('2000.00');
    expect(e.maturityValue).toBe('14000.00');
    expect(e.goodsValue).toBe('14000.00');
  });

  it('percentage bonus: 5% of 12000 = 600 -> 12600', () => {
    const e = evaluatePlan(chit({ bonusType: 'PERCENTAGE', bonusValue: '5' }), '2027-01-01');
    expect(e.valid).toBe(true);
    expect(e.bonusAmount).toBe('600.00');
    expect(e.maturityValue).toBe('12600.00');
  });

  it('rounds a percentage bonus to the paisa (half up)', () => {
    const e = evaluatePlan(chit({ totalValue: '3333', defaultInstallmentAmount: '1111', installmentCount: 3, durationValue: 3, bonusType: 'PERCENTAGE', bonusValue: '2.5' }), '2027-01-01');
    expect(e.bonusAmount).toBe('83.33'); // 83.325 -> 83.33
    expect(e.maturityValue).toBe('3416.33');
  });

  it('a bonus replaces the need for a separate goods value', () => {
    expect(errors(evaluatePlan(chit({ bonusType: 'NONE' }), '2027-01-01'))).toContain('benefit_value_required');
    expect(errors(evaluatePlan(chit({ bonusType: 'EMI_COUNT', bonusValue: '1' }), '2027-01-01'))).not.toContain('benefit_value_required');
  });

  it('rejects a missing or out-of-range bonus', () => {
    expect(errors(evaluatePlan(chit({ bonusType: 'EMI_COUNT', bonusValue: null }), '2027-01-01'))).toContain('bonus_invalid');
    expect(errors(evaluatePlan(chit({ bonusType: 'PERCENTAGE', bonusValue: '150' }), '2027-01-01'))).toContain('bonus_invalid');
    expect(errors(evaluatePlan(chit({ bonusType: 'EMI_COUNT', bonusValue: '121' }), '2027-01-01'))).toContain('bonus_invalid');
  });

  it('zero bonus is allowed and yields final value = total paid', () => {
    const e = evaluatePlan(chit({ bonusType: 'EMI_COUNT', bonusValue: '0' }), '2027-01-01');
    expect(e.valid).toBe(true);
    expect(e.bonusAmount).toBe('0.00');
    expect(e.maturityValue).toBe('12000.00');
  });

  it('plans without a bonus are unaffected', () => {
    const e = evaluatePlan(base(), '2027-01-01');
    expect(e.bonusAmount).toBeNull();
    expect(e.maturityValue).toBeNull();
  });
});
