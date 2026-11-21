'use client';

import { ArrowRightOutlined, GiftOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Empty, Progress, Skeleton } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { GlassCard } from '@/components/common/Glass';
import { StatusPill } from '@/components/common/StatusPill';
import { useMySubscriptions } from '@/features/plans/plans-api';
import { formatDate } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import { useI18n } from '@/i18n';

/** Customer portal: the plans this customer has joined or applied for. */
export function MyPlans() {
  const { t } = useI18n();
  const x = t.portal;
  const { data, isLoading } = useMySubscriptions();
  const items = data?.items ?? [];
  return (
    <GlassCard title={x.myPlans} extra={<Link href="/join"><Button type="primary" size="small" icon={<PlusOutlined />}>{x.joinPlan}</Button></Link>}>
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : !items.length ? (
        <Empty image={<GiftOutlined style={{ fontSize: 46, color: '#a78bfa' }} />} description={x.noPlans}>
          <Link href="/join"><Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end">{x.browse}</Button></Link>
        </Empty>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {items.map((s, i) => {
            const pct = Math.round((s.summary.installmentsPaid / Math.max(1, s.summary.installmentCount)) * 100);
            return (
              <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Link
                  href={`/portal/subscriptions/${s.id}`}
                  style={{ display: 'block', color: 'inherit', textDecoration: 'none', padding: 16, borderRadius: 16, background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.07)' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15.5 }}>{s.plan.planName}</div>
                      <div className="dim mono" style={{ fontSize: 12 }}>{s.subscriptionNumber}</div>
                    </div>
                    <StatusPill status={s.status} pulse={s.status === 'PENDING_APPROVAL'} />
                  </div>
                  {s.status === 'PENDING_APPROVAL' && <div className="dim" style={{ fontSize: 13, marginTop: 10 }}>{x.waiting}</div>}
                  {(s.status === 'REJECTED' || s.status === 'CANCELLED') && s.statusReason && <div className="dim" style={{ fontSize: 13, marginTop: 10 }}>{x.reason(s.statusReason)}</div>}
                  {(s.status === 'ACTIVE' || s.status === 'COMPLETED') && (
                    <>
                      <Progress percent={pct} showInfo={false} strokeColor={{ '0%': '#7c5cff', '100%': '#22d3ee' }} railColor="rgba(255,255,255,0.08)" style={{ margin: '12px 0 4px' }} />
                      <div className="dim" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, flexWrap: 'wrap', gap: 8 }}>
                        <span>{x.paidSummary(s.summary.installmentsPaid, s.summary.installmentCount, formatMoney(s.summary.totalPaid), formatMoney(s.agreedTotalValue))}</span>
                        {s.summary.nextInstallment && (
                          <span style={{ color: s.summary.overdueCount ? '#fb7185' : undefined }}>
                            {x.next(formatMoney(s.summary.nextInstallment.amount), formatDate(s.summary.nextInstallment.dueDate))}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
