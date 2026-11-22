'use client';

import { CalendarOutlined, CheckCircleFilled, ClockCircleOutlined, CopyOutlined, GiftOutlined, TrophyOutlined, WalletOutlined, WarningFilled } from '@ant-design/icons';
import { Alert, App, Button, Col, Progress, Row, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { GlassCard } from '@/components/common/Glass';
import { ink, StatusPill } from '@/components/common/StatusPill';
import { useI18n } from '@/i18n';
import { ScheduleList } from '@/features/plans/PlanPresentation';
import { TermsCard } from '@/features/plans/TermsCard';
import { formatDate } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import type { MemberView } from './membership-api';
import { alpha } from '@/utils/color';

/** Big, copyable member ID. */
export function MemberIdBadge({ id, size = 'large' }: { id: string; size?: 'large' | 'small' }) {
  const { message } = App.useApp();
  const { t } = useI18n();
  const copy = () => navigator.clipboard?.writeText(id).then(() => message.success(t.member.copied), () => undefined);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: size === 'large' ? '12px 18px' : '6px 12px', borderRadius: 14, background: 'rgb(var(--violet-rgb) / 0.14)', border: '1px dashed rgb(var(--violet-2-rgb) / 0.6)' }}>
      <span className="mono" style={{ fontSize: size === 'large' ? 26 : 15, fontWeight: 800, letterSpacing: '0.04em' }}>{id}</span>
      <Tooltip title={t.member.copy}><Button type="text" size="small" icon={<CopyOutlined />} onClick={copy} aria-label={t.member.copyLabel} /></Tooltip>
    </span>
  );
}

function Tile({ icon, label, value, hint, tone }: { icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode; tone: string }) {
  return (
    <div style={{ height: '100%', padding: 16, borderRadius: 16, background: `linear-gradient(135deg, ${alpha(tone, 0.11)}, var(--surface-1))`, border: `1px solid ${alpha(tone, 0.2)}` }}>
      <div className="dim" style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ color: ink(tone) }}>{icon}</span>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.01em', marginTop: 4 }}>{value}</div>
      {hint && <div className="dim" style={{ fontSize: 12.5, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

const NOTE_TYPE: Record<string, 'info' | 'warning' | 'success' | 'error'> = {
  PENDING_APPROVAL: 'info', SUSPENDED: 'warning', DEFAULTED: 'error', COMPLETED: 'success', PARTIALLY_COMPLETED: 'success', CANCELLED: 'info', REJECTED: 'info',
};

/** A member's chit: status, EMI, paid / outstanding, next due, value at maturity, the EMI schedule and the plan's terms. */
export function MemberChitView({ view, businessName }: { view: MemberView; businessName?: string }) {
  const { t } = useI18n();
  const m = t.member;
  const p = view.plan;
  const s = p?.summary;
  const c = p?.terms.config;
  const note = p ? m.statusNote[p.status] : undefined;
  const paidPct = s && Number(s.totalDue) > 0 ? Math.round((Number(s.totalPaid) / Number(s.totalDue)) * 100) : 0;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <GlassCard padding={22}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div className="dim" style={{ fontSize: 13 }}>{m.memberLabel}</div>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{view.member.name}</div>
            <div className="dim" style={{ fontSize: 13 }}>{m.mobileLabel(view.member.mobile ?? '—')}</div>
          </div>
          <MemberIdBadge id={view.member.memberId} size="small" />
        </div>
        {view.member.status === 'PENDING_APPROVAL' && <Alert style={{ marginTop: 16 }} type="info" showIcon title={m.willConfirm(businessName ?? m.theBusiness)} />}
        {(view.member.status === 'SUSPENDED' || view.member.status === 'REJECTED') && <Alert style={{ marginTop: 16 }} type="warning" showIcon title={m.notActive} />}
      </GlassCard>

      {!p ? (
        <GlassCard padding={28}><span className="dim">{m.noPlan}</span></GlassCard>
      ) : (
        <>
          <GlassCard padding={22}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <div className="dim" style={{ fontSize: 13 }}><GiftOutlined /> {m.yourPlan}</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{p.planName}</div>
                <div className="dim mono" style={{ fontSize: 12.5 }}>{m.joined(p.subscriptionNumber, formatDate(p.applicationDate))}</div>
              </div>
              <StatusPill status={p.status} pulse={p.status === 'ACTIVE'} />
            </div>
            {note && <Alert type={NOTE_TYPE[p.status] ?? 'info'} showIcon style={{ marginBottom: 16 }} title={note} description={p.statusReason ?? undefined} />}

            <Row gutter={[12, 12]}>
              <Col xs={12} lg={6}>
                <Tile icon={<CalendarOutlined />} tone="var(--violet)" label={m.monthlyEmi} value={formatMoney(c?.defaultInstallmentAmount)} hint={m.emiRange(s?.installmentCount ?? 0, formatDate(p.startDate), formatDate(p.installments.at(-1)?.dueDate ?? p.maturityDate))} />
              </Col>
              <Col xs={12} lg={6}>
                <Tile icon={<CheckCircleFilled />} tone="#34d399" label={m.paidSoFar} value={formatMoney(s?.totalPaid)} hint={m.paidOf(s?.installmentsPaid ?? 0, s?.installmentCount ?? 0)} />
              </Col>
              <Col xs={12} lg={6}>
                {s && s.overdueCount > 0 ? (
                  <Tile icon={<WarningFilled />} tone="#fb7185" label={m.overdue} value={formatMoney(s.overdueAmount)} hint={m.overdueCount(s.overdueCount)} />
                ) : (
                  <Tile
                    icon={<ClockCircleOutlined />}
                    tone="#fbbf24"
                    label={m.nextEmi}
                    value={s?.nextInstallment ? formatMoney(s.nextInstallment.amount) : '—'}
                    hint={s?.nextInstallment ? m.dueOn(formatDate(s.nextInstallment.dueDate)) : p.status === 'COMPLETED' ? m.allPaid : undefined}
                  />
                )}
              </Col>
              <Col xs={12} lg={6}>
                <Tile
                  icon={<TrophyOutlined />}
                  tone="#22d3ee"
                  label={m.receiveAtMaturity}
                  value={formatMoney(p.terms.maturityValue ?? p.terms.goodsValue ?? c?.totalValue)}
                  hint={p.terms.bonusAmount && Number(p.terms.bonusAmount) > 0 ? m.inclBonus(formatMoney(p.terms.bonusAmount), formatDate(p.maturityDate)) : formatDate(p.maturityDate)}
                />
              </Col>
            </Row>

            <div style={{ marginTop: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4, gap: 10, flexWrap: 'wrap' }}>
                <span className="dim"><WalletOutlined /> {m.paidOfTotal(formatMoney(s?.totalPaid), formatMoney(s?.totalDue))}</span>
                <span className="dim">{m.balance(formatMoney(s?.outstanding))}</span>
              </div>
              <Progress percent={paidPct} showInfo={false} strokeColor={{ from: 'var(--violet)', to: 'var(--c-green)' }} />
            </div>
            {c?.maturityBenefitDescription && (
              <div style={{ marginTop: 12, fontSize: 13.5 }}><GiftOutlined style={{ color: 'var(--c-amber)' }} /> {c.maturityBenefitDescription}</div>
            )}
          </GlassCard>

          <GlassCard title={m.emiSchedule} padding={22}>
            <ScheduleList rows={p.installments.map((i) => ({ installmentNumber: i.installmentNumber, dueDate: i.dueDate, amount: i.amountDue, status: i.status, amountPaid: i.amountPaid }))} maxHeight={460} compact />
          </GlassCard>

          <TermsCard terms={c?.termsAndConditions} compact />
        </>
      )}

      {view.history.length > 0 && (
        <GlassCard title={m.earlierPlans} padding={22}>
          <div style={{ display: 'grid', gap: 8 }}>
            {view.history.map((h) => (
              <div key={h.subscriptionNumber} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--surface-1)' }}>
                <span><strong>{h.planName}</strong> <span className="dim mono" style={{ fontSize: 12 }}>{h.subscriptionNumber}</span></span>
                <StatusPill status={h.status} />
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
