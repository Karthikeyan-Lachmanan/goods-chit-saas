'use client';

import { ArrowRightOutlined, CheckCircleFilled, GiftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { motion } from 'framer-motion';
import { fadeUp } from '@/components/common/Glass';
import { ink } from '@/components/common/StatusPill';
import type { PublicPlanCard } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useI18n } from '@/i18n';
import { durationText, formatMoney, perFrequency } from '@/utils/money';
import { alpha } from '@/utils/color';

/** Card accent pairs; theme variables, so they are orange on the bright pages. */
const ACCENTS = [
  ['var(--violet)', 'var(--cyan-2)'],
  ['var(--pink)', 'var(--pink-2)'],
  ['var(--plan-3a)', 'var(--plan-3b)'],
  ['var(--plan-4a)', 'var(--plan-4b)'],
];

/** Premium plan card for the public catalogue and the join wizard. */
export function PublicPlanCardView({
  plan,
  index = 0,
  selected,
  onSelect,
  actionLabel,
}: {
  plan: PublicPlanCard;
  index?: number;
  selected?: boolean;
  onSelect?: () => void;
  actionLabel?: string;
}) {
  const { t } = useI18n();
  const [a, b] = ACCENTS[index % ACCENTS.length]!;
  const per = plan.installmentFrequency === 'CUSTOM' ? null : perFrequency(plan.installmentFrequency);
  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -6 }}
      className="glass glass--interactive"
      onClick={onSelect}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      aria-pressed={onSelect ? !!selected : undefined}
      onKeyDown={(e) => onSelect && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
      style={{
        padding: 0, overflow: 'hidden', cursor: onSelect ? 'pointer' : 'default', display: 'flex', flexDirection: 'column', height: '100%',
        outline: selected ? `2px solid ${a}` : undefined, boxShadow: selected ? `0 24px 60px -24px ${a}` : undefined,
      }}
    >
      <div style={{ padding: '22px 22px 18px', background: `linear-gradient(135deg, ${alpha(a, 0.2)}, ${alpha(b, 0.08)})`, borderBottom: '1px solid var(--line)', position: 'relative' }}>
        {selected && <CheckCircleFilled style={{ position: 'absolute', top: 16, right: 16, fontSize: 22, color: 'var(--c-green)' }} aria-label={t.plan.selected} />}
        {plan.category && <div className="eyebrow" style={{ padding: '3px 10px', fontSize: 10.5, marginBottom: 12 }}>{plan.category}</div>}
        <div style={{ fontWeight: 800, fontSize: 19, letterSpacing: '-0.015em', paddingRight: 26 }}>{plan.planName}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 14 }}>
          <span style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.03em', background: `linear-gradient(120deg, var(--text-strong), ${ink(b)})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
            {per ? formatMoney(plan.defaultInstallmentAmount) : formatMoney(plan.totalValue)}
          </span>
          <span className="dim">{per ? t.plan.perPeriod(per) : t.plan.total}</span>
        </div>
        <div className="dim" style={{ fontSize: 13 }}>
          {(plan.installmentFrequency === 'MONTHLY' ? t.plan.emisAndDuration : t.plan.installmentsAndDuration)(plan.installmentCount, durationText(plan.durationValue, plan.durationUnit))}
          {per && ` · ${t.plan.totalAmount(formatMoney(plan.totalValue))}`}
        </div>
      </div>
      <div style={{ padding: '18px 22px 22px', display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <GiftOutlined style={{ color: ink(b), marginTop: 4 }} />
          <div>
            <div style={{ fontWeight: 600 }}>{plan.maturityBenefitDescription}</div>
            {plan.maturityValue ? (
              <div style={{ fontSize: 12.5, marginTop: 2 }}>
                <strong style={{ color: 'var(--c-green)' }}>{t.plan.getValue(formatMoney(plan.maturityValue))}</strong>
                {plan.bonusAmount && Number(plan.bonusAmount) > 0 && <span className="dim"> · {t.plan.includesBonus(formatMoney(plan.bonusAmount))}</span>}
              </div>
            ) : (
              plan.goodsValue && <div className="dim" style={{ fontSize: 12.5 }}>{t.plan.goodsWorth(formatMoney(plan.goodsValue))}</div>
            )}
          </div>
        </div>
        {plan.items.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {plan.items.slice(0, 4).map((i, idx) => (
              <span key={idx} style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, background: 'var(--line)' }}>
                {Number(i.quantity)} × {i.name}
              </span>
            ))}
            {plan.items.length > 4 && <span className="dim" style={{ fontSize: 12 }}>{t.plan.moreItems(plan.items.length - 4)}</span>}
          </div>
        )}
        <div className="dim" style={{ fontSize: 12.5 }}>
          {plan.scheduleType === 'FIXED_DATES' && plan.firstDueDate ? t.plan.firstInstallment(formatDate(plan.firstDueDate)) : t.plan.startsWhenJoin}
          {plan.enrollmentDeadline && ` · ${t.plan.joinBy(formatDate(plan.enrollmentDeadline))}`}
        </div>
        <Button
          type={selected ? 'primary' : 'default'}
          block
          size="large"
          icon={<ArrowRightOutlined />}
          iconPlacement="end"
          style={{ marginTop: 'auto' }}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.();
          }}
        >
          {selected ? t.plan.selected : (actionLabel ?? t.plan.joinThisPlan)}
        </Button>
      </div>
    </motion.div>
  );
}
