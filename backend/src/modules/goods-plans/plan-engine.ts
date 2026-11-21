import { Prisma } from '@prisma/client';
import type {
  DurationUnit,
  InstallmentFrequency,
  LateFeeFrequency,
  LateFeeType,
  MaturityBenefitType,
  ScheduleType,
} from '@prisma/client';
import { addDuration, IsoDate, isIsoDate } from '../../common/utils/dates';

/**
 * Pure plan engine: turns a plan version configuration into an explicit
 * installment schedule and reports every problem with it. Used by the live
 * preview, by publish-time validation and by subscription creation, so the
 * schedule a customer sees is exactly the one that is stored.
 *
 * All money is Decimal (never JS floats). Nothing here is hardcoded to a
 * particular duration, count or amount.
 */
const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

export const MAX_INSTALLMENTS = 520;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export interface InstallmentInput {
  amount?: string | null;
  /** FIXED_DATES + CUSTOM. */
  dueDate?: IsoDate | null;
  /** FROM_ENROLLMENT + CUSTOM: days after enrollment (0 = on the day). */
  offsetDays?: number | null;
}

export interface PlanItemInput {
  name: string;
  quantity: string;
  unit: string;
  unitValue?: string | null;
  productId?: string | null;
}

/**
 * How the chit's final value is built on top of what the customer pays:
 * EMI_COUNT adds `bonusValue` extra installments, PERCENTAGE adds `bonusValue`% of the total paid.
 */
export type BonusType = 'NONE' | 'EMI_COUNT' | 'PERCENTAGE';
export const BONUS_TYPES: BonusType[] = ['NONE', 'EMI_COUNT', 'PERCENTAGE'];
export const MAX_BONUS_EMIS = 120;
export const MAX_BONUS_PERCENT = 100;

export interface PlanConfig {
  /** What the customer pays in total (= sum of installments). */
  totalValue: string;
  durationValue: number;
  durationUnit: DurationUnit;
  installmentFrequency: InstallmentFrequency;
  installmentCount: number;
  defaultInstallmentAmount: string;
  scheduleType: ScheduleType;
  /** FIXED_DATES: first installment date. */
  startDate?: IsoDate | null;
  /** Per-installment amount overrides (any frequency) and dates/offsets (CUSTOM). */
  installments?: InstallmentInput[] | null;
  enrollmentStartDate?: IsoDate | null;
  enrollmentDeadline?: IsoDate | null;
  gracePeriodDays: number;
  lateFeeType: LateFeeType;
  lateFeeValue?: string | null;
  lateFeeFrequency?: LateFeeFrequency | null;
  lateFeeMaxAmount?: string | null;
  allowPartialPayment: boolean;
  allowAdvancePayment: boolean;
  maturityBenefitType: MaturityBenefitType;
  maturityBenefitDescription: string;
  maturityBenefitValue?: string | null;
  items: PlanItemInput[];
  bonusType?: BonusType | null;
  /** Number of bonus EMIs (EMI_COUNT) or bonus percent (PERCENTAGE), up to 2 decimals. */
  bonusValue?: string | null;
  /** Numbered terms the customer accepts, per language. */
  termsAndConditions?: PlanTerms | null;
}

export interface PlanTerms {
  en: string[];
  ta: string[];
}
export const MAX_TERMS = 30;
export const MAX_TERM_LENGTH = 500;

export interface ScheduleRow {
  installmentNumber: number;
  dueDate: IsoDate;
  amount: string;
  /** How the date is stored on plan_installment_rules. */
  rule: { dueDate: IsoDate } | { unit: DurationUnit; offset: number };
}

export interface PlanIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  field?: string;
  installment?: number;
}

export interface PlanEvaluation {
  schedule: ScheduleRow[];
  scheduledTotal: string;
  totalValue: string;
  firstDueDate: IsoDate | null;
  lastDueDate: IsoDate | null;
  maturityDate: IsoDate | null;
  goodsValue: string | null;
  /** Bonus added on top of the total paid (null when the plan has no bonus). */
  bonusAmount: string | null;
  /** Final chit value at maturity: total paid + bonus (null when the plan has no bonus). */
  maturityValue: string | null;
  issues: PlanIssue[];
  valid: boolean;
}

const money = (s: string | null | undefined): Decimal | null => (s != null && MONEY.test(String(s).trim()) ? new D(String(s).trim()) : null);
const fmt = (d: Decimal) => d.toFixed(2);

function stepRule(freq: InstallmentFrequency, i: number): { unit: DurationUnit; offset: number } {
  switch (freq) {
    case 'WEEKLY':
      return { unit: 'WEEKS', offset: i };
    case 'MONTHLY':
      return { unit: 'MONTHS', offset: i };
    case 'QUARTERLY':
      return { unit: 'MONTHS', offset: i * 3 };
    default:
      return { unit: 'DAYS', offset: 0 };
  }
}

/**
 * @param anchor enrollment date used for FROM_ENROLLMENT schedules (a
 *        subscription's start, or "today" for a preview). Ignored for FIXED_DATES.
 */
export function evaluatePlan(cfg: PlanConfig, anchor: IsoDate): PlanEvaluation {
  const issues: PlanIssue[] = [];
  const err = (code: string, message: string, extra: Partial<PlanIssue> = {}) => issues.push({ level: 'error', code, message, ...extra });
  const warn = (code: string, message: string, extra: Partial<PlanIssue> = {}) => issues.push({ level: 'warning', code, message, ...extra });

  const n = cfg.installmentCount;
  const custom = cfg.installmentFrequency === 'CUSTOM';
  const fixed = cfg.scheduleType === 'FIXED_DATES';
  const overrides = cfg.installments ?? [];

  if (!Number.isInteger(cfg.durationValue) || cfg.durationValue < 1) err('duration_invalid', 'Duration must be a whole number of at least 1.', { field: 'durationValue' });
  if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) {
    err('count_invalid', `Number of installments must be between 1 and ${MAX_INSTALLMENTS}.`, { field: 'installmentCount' });
  }
  const total = money(cfg.totalValue);
  if (!total) err('total_invalid', 'Total value must be an amount with up to 2 decimals.', { field: 'totalValue' });
  else if (total.lte(0)) err('total_invalid', 'Total value must be greater than zero.', { field: 'totalValue' });
  const defaultAmount = money(cfg.defaultInstallmentAmount);
  if (!defaultAmount) err('default_amount_invalid', 'Default installment amount must be an amount with up to 2 decimals.', { field: 'defaultInstallmentAmount' });

  if (custom && overrides.length !== n) {
    err('count_mismatch', `A custom schedule needs exactly ${n} installment rows; ${overrides.length} given.`, { field: 'installments' });
  } else if (!custom && overrides.length > n) {
    err('count_mismatch', `${overrides.length} installment overrides given for ${n} installments.`, { field: 'installments' });
  }
  if (fixed && !custom && !isIsoDate(cfg.startDate)) err('start_date_required', 'Choose the first installment date.', { field: 'startDate' });

  // ---- build the schedule
  const schedule: ScheduleRow[] = [];
  const structuralOk = !issues.some((i) => i.level === 'error' && ['count_invalid', 'count_mismatch', 'start_date_required', 'default_amount_invalid'].includes(i.code));
  if (structuralOk && Number.isInteger(n) && n >= 1) {
    for (let i = 0; i < n; i++) {
      const o = overrides[i] ?? {};
      const amount = o.amount != null && String(o.amount).trim() !== '' ? money(o.amount) : defaultAmount;
      if (!amount) {
        err('amount_invalid', `Installment ${i + 1}: amount must be a valid amount with up to 2 decimals.`, { installment: i + 1 });
        continue;
      }
      let dueDate: IsoDate | null = null;
      let rule: ScheduleRow['rule'];
      if (fixed) {
        if (custom) {
          if (!isIsoDate(o.dueDate)) {
            err('due_date_invalid', `Installment ${i + 1}: choose a due date.`, { installment: i + 1 });
            continue;
          }
          dueDate = o.dueDate;
        } else {
          const step = stepRule(cfg.installmentFrequency, i);
          dueDate = addDuration(cfg.startDate!, step.offset, step.unit);
        }
        rule = { dueDate };
      } else {
        if (custom) {
          if (!Number.isInteger(o.offsetDays) || (o.offsetDays as number) < 0) {
            err('offset_invalid', `Installment ${i + 1}: enter the number of days after enrollment (0 or more).`, { installment: i + 1 });
            continue;
          }
          rule = { unit: 'DAYS', offset: o.offsetDays as number };
        } else {
          rule = stepRule(cfg.installmentFrequency, i);
        }
        dueDate = addDuration(anchor, rule.offset, rule.unit);
      }
      schedule.push({ installmentNumber: i + 1, dueDate, amount: fmt(amount), rule });
    }
  }

  // ---- schedule rules
  for (let i = 1; i < schedule.length; i++) {
    if (schedule[i]!.dueDate <= schedule[i - 1]!.dueDate) {
      err('dates_not_increasing', `Installment ${schedule[i]!.installmentNumber} must fall after installment ${schedule[i - 1]!.installmentNumber}.`, {
        installment: schedule[i]!.installmentNumber,
      });
    }
  }
  const scheduled = schedule.reduce((s, r) => s.plus(r.amount), new D(0));
  const complete = schedule.length === n;
  if (complete && total && !scheduled.eq(total)) {
    err('total_mismatch', `Installments add up to ${fmt(scheduled)} but the plan total is ${fmt(total)}. They must match exactly.`, { field: 'totalValue' });
  }
  if (schedule.some((r) => new D(r.amount).isZero())) warn('zero_installment', 'One or more installments are zero.');

  const firstDue = schedule[0]?.dueDate ?? null;
  const lastDue = schedule[schedule.length - 1]?.dueDate ?? null;
  const durationAnchor = fixed ? (isIsoDate(cfg.startDate) ? cfg.startDate : firstDue) : anchor;
  const maturityDate = durationAnchor && Number.isInteger(cfg.durationValue) && cfg.durationValue > 0 ? addDuration(durationAnchor, cfg.durationValue, cfg.durationUnit) : null;
  if (maturityDate && lastDue && lastDue > maturityDate) {
    err('beyond_duration', `The last installment (${lastDue}) falls after the plan ends (${maturityDate}). Lengthen the duration or move the dates.`, { field: 'durationValue' });
  }

  // ---- enrollment window
  const { enrollmentStartDate: es, enrollmentDeadline: ed } = cfg;
  if (es != null && !isIsoDate(es)) err('enrollment_start_invalid', 'Enrollment start must be a valid date.', { field: 'enrollmentStartDate' });
  if (ed != null && !isIsoDate(ed)) err('enrollment_deadline_invalid', 'Enrollment deadline must be a valid date.', { field: 'enrollmentDeadline' });
  if (isIsoDate(es) && isIsoDate(ed) && ed < es) err('enrollment_window_invalid', 'The enrollment deadline is before enrollment opens.', { field: 'enrollmentDeadline' });
  if (fixed && firstDue && isIsoDate(ed) && ed > firstDue) {
    warn('late_joiners', `Customers who join after ${firstDue} will start with installments already due.`, { field: 'enrollmentDeadline' });
  }

  // ---- payments & late fee
  if (!Number.isInteger(cfg.gracePeriodDays) || cfg.gracePeriodDays < 0 || cfg.gracePeriodDays > 365) {
    err('grace_invalid', 'Grace period must be between 0 and 365 days.', { field: 'gracePeriodDays' });
  }
  if (cfg.lateFeeType !== 'NONE') {
    const v = money(cfg.lateFeeValue);
    if (!v || v.lte(0)) err('late_fee_invalid', 'Enter the late fee amount or percentage.', { field: 'lateFeeValue' });
    else if (cfg.lateFeeType === 'PERCENTAGE' && v.gt(100)) err('late_fee_invalid', 'A percentage late fee cannot exceed 100%.', { field: 'lateFeeValue' });
    if (cfg.lateFeeMaxAmount != null && cfg.lateFeeMaxAmount !== '' && !money(cfg.lateFeeMaxAmount)) {
      err('late_fee_max_invalid', 'Maximum late fee must be a valid amount.', { field: 'lateFeeMaxAmount' });
    }
    if (!cfg.lateFeeFrequency) err('late_fee_frequency_required', 'Choose how often the late fee applies.', { field: 'lateFeeFrequency' });
  }

  // ---- maturity benefit & goods
  if (!cfg.maturityBenefitDescription?.trim()) err('benefit_description_required', 'Describe what the customer receives at maturity.', { field: 'maturityBenefitDescription' });
  if (cfg.maturityBenefitType === 'GOODS_PACKAGE' && cfg.items.length === 0) err('items_required', 'Add the goods included in the package.', { field: 'items' });
  // ---- bonus -> final chit value
  const bonusType: BonusType = cfg.bonusType ?? 'NONE';
  let bonusAmount: Decimal | null = null;
  if (bonusType !== 'NONE') {
    const bv = money(cfg.bonusValue);
    const max = bonusType === 'EMI_COUNT' ? MAX_BONUS_EMIS : MAX_BONUS_PERCENT;
    if (!bv) {
      err('bonus_invalid', bonusType === 'EMI_COUNT' ? 'Enter the number of bonus EMIs.' : 'Enter the bonus percentage.', { field: 'bonusValue' });
    } else if (bv.gt(max)) {
      err('bonus_invalid', bonusType === 'EMI_COUNT' ? `Bonus cannot exceed ${MAX_BONUS_EMIS} EMIs.` : `Bonus cannot exceed ${MAX_BONUS_PERCENT}%.`, { field: 'bonusValue' });
    } else if (bonusType === 'EMI_COUNT' && defaultAmount) {
      bonusAmount = defaultAmount.times(bv).toDecimalPlaces(2, D.ROUND_HALF_UP);
    } else if (bonusType === 'PERCENTAGE' && total) {
      bonusAmount = total.times(bv).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
    }
  }
  const maturityValue = bonusAmount && total ? total.plus(bonusAmount) : null;

  if (cfg.maturityBenefitType === 'FIXED_GOODS_VALUE' && bonusType === 'NONE' && !money(cfg.maturityBenefitValue)) {
    err('benefit_value_required', 'Enter the goods value the customer can redeem.', { field: 'maturityBenefitValue' });
  }
  let goodsValue: Decimal | null = null;
  cfg.items.forEach((it, idx) => {
    const q = /^\d{1,9}(\.\d{1,3})?$/.test(String(it.quantity)) ? new D(it.quantity) : null;
    if (!it.name?.trim()) err('item_name_required', `Goods item ${idx + 1}: enter a name.`, { field: 'items' });
    if (!q || q.lte(0)) err('item_quantity_invalid', `Goods item ${idx + 1}: quantity must be greater than zero.`, { field: 'items' });
    if (!it.unit?.trim()) err('item_unit_required', `Goods item ${idx + 1}: enter a unit (box, kg, pcs...).`, { field: 'items' });
    if (it.unitValue != null && it.unitValue !== '') {
      const uv = money(it.unitValue);
      if (!uv) err('item_value_invalid', `Goods item ${idx + 1}: value must be a valid amount.`, { field: 'items' });
      else if (q) goodsValue = (goodsValue ?? new D(0)).plus(uv.times(q));
    }
  });
  const benefitValue = money(cfg.maturityBenefitValue);
  if (benefitValue) goodsValue = benefitValue;
  if (maturityValue) goodsValue = maturityValue;

  return {
    schedule,
    scheduledTotal: fmt(scheduled),
    totalValue: total ? fmt(total) : String(cfg.totalValue ?? ''),
    firstDueDate: firstDue,
    lastDueDate: lastDue,
    maturityDate,
    goodsValue: goodsValue ? (goodsValue as Decimal).toFixed(2) : null,
    bonusAmount: bonusAmount ? fmt(bonusAmount) : null,
    maturityValue: maturityValue ? fmt(maturityValue) : null,
    issues,
    valid: !issues.some((i) => i.level === 'error'),
  };
}

/** Even split helper for the builder: total / count with the remainder on the last installment. */
export function splitEvenly(total: string, count: number): string[] {
  const t = new D(total);
  const base = t.div(count).toDecimalPlaces(2, D.ROUND_DOWN);
  const out = Array.from({ length: count }, () => base);
  out[count - 1] = t.minus(base.times(count - 1));
  return out.map(fmt);
}
