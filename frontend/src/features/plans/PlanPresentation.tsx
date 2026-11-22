'use client';

import { CalendarOutlined, CheckCircleFilled, ClockCircleOutlined, GiftOutlined, InfoCircleFilled, WarningFilled } from '@ant-design/icons';
import { Descriptions, Tag } from 'antd';
import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { StatusPill } from '@/components/common/StatusPill';
import { useI18n } from '@/i18n';
import type { Dict } from '@/i18n/en';
import type { InstallmentStatus, PlanConfig, PlanIssue, PlanItemInput, ScheduleRow } from '@/types/api';
import { formatDate } from '@/utils/format';
import { durationText, formatMoney, frequencyLabel, perFrequency } from '@/utils/money';

type Row = ScheduleRow & { status?: InstallmentStatus; amountPaid?: string };

/** Installment timeline. Long schedules scroll inside a fixed-height panel. */
export function ScheduleList({ rows, maxHeight = 380, compact }: { rows: Row[]; maxHeight?: number; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div style={{ maxHeight, overflowY: 'auto', paddingRight: 4, display: 'grid', gap: 8 }} role="list" aria-label={t.plan.schedule.label}>
      {rows.map((r, i) => (
        <motion.div
          key={r.installmentNumber}
          role="listitem"
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: Math.min(i, 12) * 0.025 }}
          style={{
            display: 'grid', gridTemplateColumns: '34px 1fr auto', gap: 12, alignItems: 'center',
            padding: compact ? '8px 12px' : '11px 14px', borderRadius: 12, background: 'var(--surface-1)', border: '1px solid var(--line)',
          }}
        >
          <span style={{ width: 30, height: 30, borderRadius: 10, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12.5, background: 'rgb(var(--violet-rgb) / 0.16)', color: 'var(--c-violet-soft)' }}>
            {r.installmentNumber}
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 600 }}>{formatDate(r.dueDate)}</span>
            {r.status && <span style={{ fontSize: 12 }}><StatusPill status={r.status} /></span>}
          </span>
          <span style={{ fontWeight: 700, textAlign: 'right' }}>
            {formatMoney(r.amount)}
            {r.amountPaid && Number(r.amountPaid) > 0 && <span className="dim" style={{ display: 'block', fontSize: 11.5, fontWeight: 500 }}>{t.plan.schedule.paid(formatMoney(r.amountPaid))}</span>}
          </span>
        </motion.div>
      ))}
    </div>
  );
}

export function GoodsList({ items }: { items: PlanItemInput[] }) {
  const { t } = useI18n();
  if (!items.length) return <span className="dim">{t.plan.noGoods}</span>;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {items.map((it, i) => (
        <div key={`${it.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--surface-1)' }}>
          <GiftOutlined style={{ color: 'var(--c-amber)' }} />
          <span style={{ flex: 1, fontWeight: 600 }}>{it.name}</span>
          <span className="dim">{Number(it.quantity)} {it.unit}</span>
          {it.unitValue && <span className="dim" style={{ fontSize: 12.5 }}>{t.plan.each(formatMoney(it.unitValue))}</span>}
        </div>
      ))}
    </div>
  );
}

function lateFeeText(c: PlanConfig, t: Dict) {
  const x = t.plan.terms;
  if (c.lateFeeType === 'NONE') return x.noLateFee;
  const amount = c.lateFeeType === 'PERCENTAGE' ? x.lateFeePercent(String(Number(c.lateFeeValue))) : formatMoney(c.lateFeeValue);
  const freq = x.lateFeeFreq[c.lateFeeFrequency ?? 'ONE_TIME'] ?? '';
  const cap = c.lateFeeMaxAmount ? x.upTo(formatMoney(c.lateFeeMaxAmount)) : '';
  return `${amount} ${freq}${cap}`;
}

/** "2 EMIs" / "5%" in the viewer's language; null when the plan has no bonus. */
export function bonusText(c: Pick<PlanConfig, 'bonusType' | 'bonusValue'>, t: Dict) {
  if (!c.bonusType || c.bonusType === 'NONE' || c.bonusValue == null) return null;
  const n = Number(c.bonusValue);
  return c.bonusType === 'EMI_COUNT' ? t.plan.terms.bonusEmis(n) : t.plan.terms.bonusPercent(n);
}

/** Plain-language key terms: what the customer pays, when, and what they receive. */
export function PlanTerms({ config, maturityDate, goodsValue, extra }: { config: PlanConfig; maturityDate?: string | null; goodsValue?: string | null; extra?: { key: string; label: ReactNode; children: ReactNode }[] }) {
  const { t } = useI18n();
  const x = t.plan.terms;
  const c = config;
  const bonus = bonusText(c, t);
  // With a bonus, the engine reports the final chit value as goodsValue.
  const bonusAmount = bonus && goodsValue ? (Number(goodsValue) - Number(c.totalValue)).toFixed(2) : null;
  return (
    <Descriptions
      column={1}
      size="small"
      items={[
        { key: 'total', label: x.totalYouPay, children: <strong style={{ fontSize: 15 }}>{formatMoney(c.totalValue)}</strong> },
        ...(bonus
          ? [
              { key: 'bonus', label: x.bonus, children: <span>{bonus}{bonusAmount && <span className="dim"> · {formatMoney(bonusAmount)}</span>}</span> },
              { key: 'final', label: x.chitValue, children: <strong style={{ fontSize: 15, color: 'var(--c-green)' }}>{formatMoney(goodsValue)}</strong> },
            ]
          : []),
        { key: 'inst', label: x.installments, children: `${c.installmentCount} × ${c.installmentFrequency === 'CUSTOM' ? x.customAmounts : formatMoney(c.defaultInstallmentAmount)} · ${frequencyLabel(c.installmentFrequency)}` },
        { key: 'dur', label: x.duration, children: `${durationText(c.durationValue, c.durationUnit)}${maturityDate ? ` · ${x.matures(formatDate(maturityDate))}` : ''}` },
        { key: 'sched', label: x.schedule, children: c.scheduleType === 'FIXED_DATES' ? x.fixedDates : x.fromJoining },
        { key: 'grace', label: x.grace, children: c.gracePeriodDays ? x.graceDays(c.gracePeriodDays) : t.common.none },
        { key: 'late', label: x.lateFee, children: lateFeeText(c, t) },
        {
          key: 'pay',
          label: x.payments,
          children: (
            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              <Tag color={c.allowPartialPayment ? 'green' : 'default'}>{c.allowPartialPayment ? x.partialAllowed : x.payInFull}</Tag>
              <Tag color={c.allowAdvancePayment ? 'green' : 'default'}>{c.allowAdvancePayment ? x.advanceAllowed : x.noAdvance}</Tag>
            </span>
          ),
        },
        {
          key: 'benefit',
          label: x.atMaturity,
          children: (
            <span>
              {c.maturityBenefitDescription}
              {goodsValue && !bonus && <span className="dim"> · {t.plan.goodsWorth(formatMoney(goodsValue))}</span>}
            </span>
          ),
        },
        ...(c.enrollmentDeadline ? [{ key: 'deadline', label: x.joinByLabel, children: formatDate(c.enrollmentDeadline) }] : []),
        ...(extra ?? []),
      ]}
    />
  );
}

/** A plan check in the viewer's language (server text when there is no translation). */
export function issueText(i: PlanIssue, t: Dict) {
  return t.plan.issueCodes[i.code] ?? i.message;
}

export function IssuesList({ issues }: { issues: PlanIssue[] }) {
  const { t } = useI18n();
  if (!issues.length) {
    return (
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--c-green)', fontWeight: 600 }}>
        <CheckCircleFilled /> {t.plan.issues.ready}
      </div>
    );
  }
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }} aria-label={t.plan.issues.label}>
      {issues.map((i, idx) => (
        <li key={`${i.code}-${idx}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, padding: '8px 12px', borderRadius: 10, background: i.level === 'error' ? 'rgba(251,113,133,0.08)' : 'rgba(251,191,36,0.08)' }}>
          {i.level === 'error' ? <WarningFilled style={{ color: 'var(--c-red)', marginTop: 3 }} aria-label={t.plan.issues.error} /> : <InfoCircleFilled style={{ color: 'var(--c-amber)', marginTop: 3 }} aria-label={t.plan.issues.warning} />}
          <span>{issueText(i, t)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Headline figures for a plan: installment amount, count, duration, total. */
export function PlanHeadline({ installment, count, frequency, duration, total, firstDue }: { installment: string; count: number; frequency: string; duration: string; total: string; firstDue?: string | null }) {
  const { t } = useI18n();
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em' }}>{frequency === 'CUSTOM' ? formatMoney(total) : formatMoney(installment)}</span>
        <span className="dim">{frequency === 'CUSTOM' ? t.plan.inTotal : t.plan.perPeriod(perFrequency(frequency))}</span>
      </div>
      <div className="dim" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, marginTop: 6 }}>
        <span><CalendarOutlined /> {t.common.units.installments(count)}</span>
        <span><ClockCircleOutlined /> {duration}</span>
        {frequency !== 'CUSTOM' && <span>{t.plan.totalAmount(formatMoney(total))}</span>}
        {firstDue && <span>{t.plan.firstDue(formatDate(firstDue))}</span>}
      </div>
    </div>
  );
}
