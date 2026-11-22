'use client';

import { CheckOutlined, CloseOutlined, StopOutlined } from '@ant-design/icons';
import { App, Button, Col, Drawer, Form, Input, Modal, Progress, Row, Skeleton, Space, Tabs } from 'antd';
import { useState } from 'react';
import { ink, StatusPill } from '@/components/common/StatusPill';
import { GoodsList, PlanTerms, ScheduleList } from '@/features/plans/PlanPresentation';
import { TermsCard } from '@/features/plans/TermsCard';
import { useI18n } from '@/i18n';
import { useSubscription, useSubscriptionAction } from '@/features/plans/plans-api';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { SubscriptionDetail } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';
import { formatMoney } from '@/utils/money';

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
      <div className="dim" style={{ fontSize: 12 }}>{label}</div>
      <div style={{ fontWeight: 800, fontSize: 17, color: tone ? ink(tone) : undefined }}>{value}</div>
    </div>
  );
}

export function SubscriptionSummary({ s }: { s: SubscriptionDetail }) {
  const { t } = useI18n();
  const d = t.subs.drawer;
  const pct = s.summary.installmentCount ? Math.round((s.summary.installmentsPaid / s.summary.installmentCount) * 100) : 0;
  return (
    <>
      <Row gutter={[10, 10]} style={{ marginBottom: 16 }}>
        <Col span={12}><Figure label={d.agreedTotal} value={formatMoney(s.agreedTotalValue)} /></Col>
        <Col span={12}><Figure label={d.outstanding} value={formatMoney(s.summary.outstanding)} /></Col>
        <Col span={12}><Figure label={d.nextInstallment} value={s.summary.nextInstallment ? `${formatMoney(s.summary.nextInstallment.amount)} · ${formatDate(s.summary.nextInstallment.dueDate)}` : d.allPaid} /></Col>
        <Col span={12}><Figure label={d.overdue} value={s.summary.overdueCount ? `${s.summary.overdueCount} · ${formatMoney(s.summary.overdueAmount)}` : d.none} tone={s.summary.overdueCount ? 'var(--c-red)' : undefined} /></Col>
      </Row>
      <div className="dim" style={{ fontSize: 12.5, marginBottom: 4 }}>{d.paidOf(s.summary.installmentsPaid, s.summary.installmentCount)}</div>
      <Progress percent={pct} showInfo={false} strokeColor={{ '0%': 'var(--violet)', '100%': 'var(--cyan-2)' }} railColor="var(--line)" />
    </>
  );
}

/** Staff view of one subscription, with approve / reject / cancel. */
export function SubscriptionDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const { t } = useI18n();
  const d = t.subs.drawer;
  const { message } = App.useApp();
  const { data: s, isLoading } = useSubscription(id);
  const act = useSubscriptionAction();
  const [reasonFor, setReasonFor] = useState<'reject' | 'cancel' | null>(null);
  const [form] = Form.useForm<{ reason: string }>();

  const approve = () =>
    act.mutate({ id: id!, action: 'approve' }, { onSuccess: () => message.success(d.approved), onError: (e) => message.error(errorMessage(e)) });
  const submitReason = async () => {
    const { reason } = await form.validateFields();
    try {
      await act.mutateAsync({ id: id!, action: reasonFor!, reason });
      message.success(reasonFor === 'reject' ? d.rejected : d.cancelled);
      setReasonFor(null);
      form.resetFields();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      size={640}
      title={s ? <span>{s.subscriptionNumber} <span style={{ marginLeft: 8 }}><StatusPill status={s.status} pulse={s.status === 'PENDING_APPROVAL'} /></span></span> : d.title}
      extra={
        s && (
          <Space>
            {s.status === 'PENDING_APPROVAL' && can('subscription.approve') && (
              <>
                <Button danger icon={<CloseOutlined />} onClick={() => setReasonFor('reject')}>{t.common.actions.reject}</Button>
                <Button type="primary" icon={<CheckOutlined />} loading={act.isPending} onClick={approve}>{t.common.actions.approve}</Button>
              </>
            )}
            {['ACTIVE', 'SUSPENDED'].includes(s.status) && can('subscription.amend') && (
              <Button danger icon={<StopOutlined />} onClick={() => setReasonFor('cancel')}>{t.common.actions.cancel}</Button>
            )}
          </Space>
        )
      }
    >
      {isLoading || !s ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : (
        <>
          {s.customer.status !== 'ACTIVE' && s.status === 'PENDING_APPROVAL' && (
            <div style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.3)', marginBottom: 16, fontSize: 13.5 }}>
              {d.customerNotActive(t.common.status[s.customer.status] ?? s.customer.status)}
            </div>
          )}
          {s.statusReason && <p className="dim" style={{ marginTop: 0 }}>{d.reason(s.statusReason)}</p>}
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18, padding: 14, borderRadius: 14, background: 'var(--surface-1)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{s.customer.name} <span className="dim mono" style={{ fontSize: 12 }}>{s.customer.customerNumber}</span></div>
              <div className="dim" style={{ fontSize: 13 }}>{s.customer.mobileNumber ?? '—'}{s.customer.email ? ` · ${s.customer.email}` : ''}</div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12.5 }} className="dim">
              <div>{d.applied(formatDate(s.applicationDate))}</div>
              <div>{s.source === 'STAFF' ? d.byStaff : d.online}</div>
            </div>
          </div>
          <SubscriptionSummary s={s} />
          <Tabs
            style={{ marginTop: 10 }}
            items={[
              { key: 'schedule', label: d.installments(s.installments.length), children: <ScheduleList rows={s.installments.map((i) => ({ installmentNumber: i.installmentNumber, dueDate: i.dueDate, amount: i.amountDue, amountPaid: i.amountPaid, status: i.status }))} maxHeight={520} compact /> },
              {
                key: 'terms', label: d.agreedTerms, children: (
                  <PlanTerms
                    config={s.terms.config}
                    maturityDate={s.terms.maturityDate}
                    goodsValue={s.terms.goodsValue}
                    extra={[
                      { key: 'plan', label: d.plan, children: d.planVersion(s.terms.planName, s.terms.versionNumber) },
                      { key: 'start', label: d.scheduleStarts, children: formatDate(s.startDate) },
                      ...(s.termsAcceptedAt ? [{ key: 'acc', label: d.termsAccepted, children: formatDateTime(s.termsAcceptedAt) }] : []),
                    ]}
                  />
                ),
              },
              {
                key: 'tc', label: d.termsTab,
                children: s.terms.config.termsAndConditions && (s.terms.config.termsAndConditions.ta.length || s.terms.config.termsAndConditions.en.length)
                  ? <TermsCard terms={s.terms.config.termsAndConditions} compact />
                  : <span className="dim">{d.noTerms}</span>,
              },
              ...(s.items.length ? [{ key: 'goods', label: d.goods, children: <GoodsList items={s.items} /> }] : []),
            ]}
          />
        </>
      )}
      <Modal
        open={!!reasonFor}
        title={reasonFor === 'reject' ? d.rejectTitle : d.cancelTitle}
        okText={reasonFor === 'reject' ? t.common.actions.reject : d.cancelOk}
        okButtonProps={{ danger: true, loading: act.isPending }}
        onOk={submitReason}
        onCancel={() => setReasonFor(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="reason" label={d.reasonAudit} rules={[{ required: true, min: 3, max: 500 }]}>
            <Input.TextArea rows={3} autoFocus />
          </Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
}
