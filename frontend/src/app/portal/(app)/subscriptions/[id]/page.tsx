'use client';

import { ArrowLeftOutlined } from '@ant-design/icons';
import { App, Button, Col, Result, Row, Skeleton } from 'antd';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { StatusPill } from '@/components/common/StatusPill';
import { GoodsList, PlanTerms, ScheduleList } from '@/features/plans/PlanPresentation';
import { useMySubscription, useWithdrawApplication } from '@/features/plans/plans-api';
import { SubscriptionSummary } from '@/features/subscriptions/SubscriptionDrawer';
import { ApiError, errorMessage } from '@/services/api/client';
import { formatDate, formatDateTime } from '@/utils/format';
import { TermsCard } from '@/features/plans/TermsCard';
import { useI18n } from '@/i18n';

export default function MySubscriptionPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const x = t.portal;
  const { message, modal } = App.useApp();
  const { data: s, isLoading, error } = useMySubscription(id);
  const withdraw = useWithdrawApplication();

  if (error) {
    return <Result status={error instanceof ApiError && error.status === 404 ? '404' : 'error'} title={x.planNotFound} extra={<Link href="/portal"><Button>{x.backToAccount}</Button></Link>} />;
  }
  if (isLoading || !s) return <Skeleton active paragraph={{ rows: 12 }} />;

  return (
    <>
      <Link href="/portal" className="dim" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 18, fontSize: 13 }}>
        <ArrowLeftOutlined /> {x.myAccount}
      </Link>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 24 }}>
        <div>
          <div className="eyebrow mono" style={{ marginBottom: 12 }}>{s.subscriptionNumber}</div>
          <h1 style={{ margin: 0, fontSize: 'clamp(26px, 3.5vw, 36px)', fontWeight: 800, letterSpacing: '-0.02em' }}>{s.plan.planName}</h1>
          <div style={{ marginTop: 10 }}><StatusPill status={s.status} pulse={s.status === 'PENDING_APPROVAL'} /></div>
        </div>
        {s.status === 'PENDING_APPROVAL' && (
          <Button
            danger
            loading={withdraw.isPending}
            onClick={() =>
              modal.confirm({
                title: x.withdrawTitle,
                content: x.withdrawBody,
                okText: x.withdraw,
                okButtonProps: { danger: true },
                onOk: () => withdraw.mutateAsync(s.id).then(() => message.success(x.withdrawn), (e) => message.error(errorMessage(e))),
              })
            }
          >
            {x.withdrawApplication}
          </Button>
        )}
      </div>
      {s.status === 'PENDING_APPROVAL' && (
        <GlassCard initial="hidden" animate="show" padding={16} style={{ marginBottom: 18 }}>
          {x.appliedOn(formatDate(s.applicationDate))}
        </GlassCard>
      )}
      {s.statusReason && (s.status === 'REJECTED' || s.status === 'CANCELLED') && (
        <GlassCard initial="hidden" animate="show" padding={16} style={{ marginBottom: 18 }}>{x.reason(s.statusReason)}</GlassCard>
      )}
      <Stagger>
        <Row gutter={[18, 18]}>
          <Col xs={24} lg={13}>
            <GlassCard title={x.summary} style={{ marginBottom: 18 }}><SubscriptionSummary s={s} /></GlassCard>
            <GlassCard title={x.agreedTerms}>
              <PlanTerms
                config={s.terms.config}
                maturityDate={s.terms.maturityDate}
                goodsValue={s.terms.goodsValue}
                extra={s.termsAcceptedAt ? [{ key: 'acc', label: x.agreedOn, children: formatDateTime(s.termsAcceptedAt) }] : []}
              />
            </GlassCard>
          </Col>
          <Col xs={24} lg={11}>
            <GlassCard title={x.installments} style={{ marginBottom: 18 }}>
              <ScheduleList rows={s.installments.map((i) => ({ installmentNumber: i.installmentNumber, dueDate: i.dueDate, amount: i.amountDue, amountPaid: i.amountPaid, status: i.status }))} maxHeight={460} compact />
            </GlassCard>
            {s.items.length > 0 && <GlassCard title={x.goods}><GoodsList items={s.items} /></GlassCard>}
            <TermsCard terms={s.terms.config.termsAndConditions} compact />
          </Col>
        </Row>
      </Stagger>
    </>
  );
}
