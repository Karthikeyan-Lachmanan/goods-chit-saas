'use client';

import {
  CarOutlined, CheckOutlined, CloseOutlined, FlagOutlined, MoreOutlined, PlusOutlined, RollbackOutlined, SafetyCertificateFilled, StopOutlined, WalletOutlined, WarningOutlined,
} from '@ant-design/icons';
import { Alert, App, Button, Descriptions, Drawer, Dropdown, Empty, Form, Segmented, Skeleton, Space, Tabs, Timeline, Tooltip } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { StatusPill } from '@/components/common/StatusPill';
import { useCustomer, useCustomerDecision, useUpdateCustomer, type CustomerInput } from '@/features/console/console-api';
import { useCollectable, usePaymentAction, usePayments } from '@/features/payments/payments-api';
import { PlanTerms } from '@/features/plans/PlanPresentation';
import { TermsCard } from '@/features/plans/TermsCard';
import { useCustomerSubscriptionHistory, useSubscription, useSubscriptionAction } from '@/features/plans/plans-api';
import type { EnrollCustomer } from '@/features/subscriptions/NewSubscriptionModal';
import { SubscriptionSummary } from '@/features/subscriptions/SubscriptionDrawer';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { InstallmentView, Payment, SubscriptionDetail } from '@/types/api';
import { formatDate, formatDateTime, fromNow } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import { CustomerForm, ReasonModal, type ReasonRequest } from './CustomerForm';
import { DeliverModal, type DeliverRequest } from './DeliverModal';

const OPEN = ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED'];
const PAYABLE = ['ACTIVE', 'DEFAULTED'];
/** Running plans that can be closed early (partially completed). */
const RUNNING = ['ACTIVE', 'DEFAULTED', 'SUSPENDED'];
/** Plans whose goods can be handed over. */
const DELIVERABLE = ['COMPLETED', 'PARTIALLY_COMPLETED'];

/** EMI schedule with each EMI's payment and the actions on it (record / verify / reject / reverse). */
function EmiPayments({ s, payments, onRecord, ask }: { s: SubscriptionDetail; payments: Payment[]; onRecord: () => void; ask: (r: ReasonRequest) => void }) {
  const { t } = useI18n();
  const d = t.members.drawer;
  const p = t.payments;
  const { can, me } = useAuth();
  const { message } = App.useApp();
  const act = usePaymentAction();
  const byEmi = useMemo(() => {
    const m = new Map<number, Payment[]>();
    for (const x of payments) m.set(x.installment.installmentNumber, [...(m.get(x.installment.installmentNumber) ?? []), x]);
    return m;
  }, [payments]);
  const live = (i: InstallmentView) => (byEmi.get(i.installmentNumber) ?? []).find((x) => x.status === 'PENDING_VERIFICATION' || x.status === 'VERIFIED');
  // The server decides which EMIs can be collected now (current EMI and the next, in order).
  const col = useCollectable('', PAYABLE.includes(s.status) && can('payment.record'), s.id);
  const nextId = col.data?.items[0]?.next?.installmentId;
  const nextPayable = nextId ? s.installments.find((i) => i.id === nextId) : undefined;

  const run = (payment: Payment, action: 'verify' | 'reject' | 'reverse', reason?: string) =>
    act.mutateAsync({ id: payment.id, action, reason }).then(
      () => message.success(action === 'verify' ? p.verified(payment.paymentNumber) : action === 'reject' ? p.rejected(payment.paymentNumber) : p.reversed(payment.paymentNumber)),
      (e) => { message.error(errorMessage(e)); throw e; },
    );

  return (
    <div style={{ display: 'grid', gap: 8 }} role="list">
      <div className="dim" style={{ fontSize: 12 }}>{d.payInOrder}</div>
      {s.installments.map((i) => {
        const pay = live(i);
        const closed = (byEmi.get(i.installmentNumber) ?? []).filter((x) => x.status === 'REJECTED' || x.status === 'REVERSED');
        const isNext = nextPayable?.id === i.id;
        return (
          <div
            key={i.id}
            role="listitem"
            style={{
              display: 'grid', gridTemplateColumns: '34px 1fr auto', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 12,
              background: isNext ? 'rgb(var(--violet-rgb) / 0.12)' : 'var(--surface-1)', border: `1px solid ${isNext ? 'rgb(var(--violet-2-rgb) / 0.45)' : 'var(--line)'}`,
            }}
          >
            <span style={{ width: 30, height: 30, borderRadius: 10, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12.5, background: 'rgb(var(--violet-rgb) / 0.16)', color: 'var(--c-violet-soft)' }}>{i.installmentNumber}</span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>{formatMoney(i.amountDue)}</strong>
                <span className="dim" style={{ fontSize: 12.5 }}>{formatDate(i.dueDate)}</span>
                {pay?.status === 'PENDING_VERIFICATION' ? <StatusPill status="PENDING" label={d.awaitingVerification} pulse /> : <StatusPill status={i.status} />}
              </span>
              {pay && (
                <span className="dim" style={{ display: 'block', fontSize: 12 }}>
                  <span className="mono">{d.receipt(pay.paymentNumber, p.modes[pay.mode] ?? pay.mode)}</span>
                  {pay.reference ? ` · ${pay.reference}` : ''} · {formatDate(pay.paidOn)} · {d.by(pay.recordedBy?.name ?? '—')}
                </span>
              )}
              {closed.map((c) => (
                <Tooltip key={c.id} title={c.closedReason}>
                  <span className="dim" style={{ display: 'block', fontSize: 11.5, textDecoration: 'line-through' }}>
                    {c.paymentNumber} · {p.status[c.status]} · {formatMoney(c.amount)}
                  </span>
                </Tooltip>
              ))}
            </span>
            <span style={{ display: 'inline-flex', gap: 6, whiteSpace: 'nowrap' }}>
              {isNext && can('payment.record') && <Button size="small" type="primary" icon={<WalletOutlined />} onClick={onRecord}>{d.record}</Button>}
              {pay?.status === 'PENDING_VERIFICATION' && (
                <>
                  {can('payment.verify') && (
                    <Tooltip title={pay.recordedBy?.id === me?.user.id ? p.verifyOwn : undefined}>
                      <Button size="small" type="primary" icon={<CheckOutlined />} disabled={pay.recordedBy?.id === me?.user.id} loading={act.isPending && act.variables?.id === pay.id} onClick={() => void run(pay, 'verify').catch(() => undefined)}>{d.verify}</Button>
                    </Tooltip>
                  )}
                  {can('payment.reject') && (
                    <Button size="small" danger icon={<CloseOutlined />} aria-label={d.reject} onClick={() => ask({ title: p.rejectTitle(pay.paymentNumber), body: p.rejectBody, okText: p.reject, submit: (r) => run(pay, 'reject', r) })} />
                  )}
                </>
              )}
              {pay?.status === 'VERIFIED' && can('payment.reverse') && (
                <Dropdown trigger={['click']} menu={{ items: [{ key: 'r', danger: true, icon: <RollbackOutlined />, label: p.reverse, onClick: () => ask({ title: p.reverseTitle(pay.paymentNumber), body: p.reverseBody, okText: p.reverse, submit: (r) => run(pay, 'reverse', r) }) }] }}>
                  <Button size="small" type="text" icon={<MoreOutlined />} aria-label={p.actionsFor(pay.paymentNumber)} />
                </Dropdown>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * One customer, everything in one place: profile and approval, their plans by
 * season, the EMI schedule with payments (record / verify / reject / reverse),
 * agreed terms and details.
 */
export function MemberDrawer({ id, onClose, onEnroll, onRecord }: {
  id: string | null;
  onClose: () => void;
  onEnroll: (c: EnrollCustomer) => void;
  onRecord: (subscriptionId: string) => void;
}) {
  const { t } = useI18n();
  const d = t.members.drawer;
  const cd = t.customers.drawer;
  const { can } = useAuth();
  const { message } = App.useApp();
  const { data: c, isLoading } = useCustomer(id);
  const history = useCustomerSubscriptionHistory(id, can('subscription.view'));
  const [subId, setSubId] = useState<string | null>(null);
  const sub = useSubscription(subId);
  const payments = usePayments({ page: 1, pageSize: 100, subscriptionId: subId ?? undefined }, !!subId && can('payment.view'));
  const update = useUpdateCustomer();
  const decide = useCustomerDecision();
  const subAct = useSubscriptionAction();
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const [deliverFor, setDeliverFor] = useState<DeliverRequest | null>(null);
  const [form] = Form.useForm<CustomerInput>();

  const subs = history.data?.items ?? [];
  // Default to the plan running now, else the most recent one.
  useEffect(() => {
    setEditing(false);
    setSubId(null);
  }, [id]);
  useEffect(() => {
    if (!subId && subs.length) setSubId((subs.find((s) => OPEN.includes(s.status)) ?? subs[0]!).id);
  }, [subs, subId]);

  const fail = (e: unknown) => { message.error(errorMessage(e)); throw e; };
  const save = async () => {
    const v = await form.validateFields();
    try {
      await update.mutateAsync({ id: id!, ...v });
      message.success(cd.updated);
      setEditing(false);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const s = sub.data && sub.data.id === subId ? sub.data : null;
  const customerActive = c?.status === 'ACTIVE';
  const hasOpen = subs.some((x) => OPEN.includes(x.status));

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      size={760}
      title={c ? <span>{c.name} <span className="dim mono" style={{ fontSize: 13, marginLeft: 8 }}>{c.customerNumber}</span></span> : cd.customer}
      extra={
        can('customer.update') && c ? (
          editing ? (
            <Space><Button onClick={() => setEditing(false)}>{t.common.actions.cancel}</Button><Button type="primary" loading={update.isPending} onClick={save}>{t.common.actions.save}</Button></Space>
          ) : (
            <Button onClick={() => { form.setFieldsValue({ ...c, mobileNumber: c.mobileNumber ?? undefined, email: c.email ?? undefined }); setEditing(true); }}>{t.common.actions.edit}</Button>
          )
        ) : null
      }
    >
      {isLoading || !c ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : editing ? (
        <Form form={form} layout="vertical" requiredMark={false}><CustomerForm /></Form>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
            <StatusPill status={c.status} pulse={c.status === 'PENDING_APPROVAL'} />
            <span className="dim">{c.mobileNumber ?? '—'}{c.email ? ` · ${c.email}` : ''}</span>
          </div>
          {c.statusReason && <p className="dim" style={{ marginTop: -6 }}>{cd.reason(c.statusReason)}</p>}
          {c.status === 'PENDING_APPROVAL' && can('customer.approve') && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              title={d.customerPending}
              action={
                <Space>
                  <Button size="small" type="primary" icon={<CheckOutlined />} loading={decide.isPending} onClick={() => decide.mutate({ id: c.id, action: 'approve' }, { onSuccess: () => message.success(t.customers.approved(c.name)), onError: (e) => message.error(errorMessage(e)) })}>{t.common.actions.approve}</Button>
                  <Button size="small" danger icon={<CloseOutlined />} onClick={() => setReason({ title: t.customers.decision.rejectTitle(c.name), okText: t.customers.decision.reject, submit: (r) => decide.mutateAsync({ id: c.id, action: 'reject', reason: r }).then(() => message.success(t.customers.decision.rejected), fail) })} />
                </Space>
              }
            />
          )}

          {/* ---- plans */}
          {!subs.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={d.noPlan} style={{ margin: '24px 0' }}>
              {customerActive && can('subscription.create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => onEnroll(c)}>{t.members.addToPlan}</Button>}
            </Empty>
          ) : (
            <>
              {subs.length > 1 && (
                <div style={{ marginBottom: 12, overflowX: 'auto' }}>
                  <Segmented
                    value={subId ?? undefined}
                    onChange={(v) => setSubId(String(v))}
                    options={subs.map((x) => ({ value: x.id, label: d.seasonOption(x.maturityDate.slice(0, 4), x.plan.planName) }))}
                  />
                </div>
              )}
              {!s ? (
                <Skeleton active paragraph={{ rows: 6 }} />
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 14 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 18 }}>{s.plan.planName}</div>
                      <div className="dim" style={{ fontSize: 12.5 }}><span className="mono">{s.subscriptionNumber}</span> · {formatDate(s.startDate)} – {formatDate(s.maturityDate)}</div>
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <StatusPill status={s.status} pulse={s.status === 'PENDING_APPROVAL'} />
                        {s.deliveredAt && <StatusPill status="DELIVERED" label={t.members.delivery.deliveredOn(formatDateTime(s.deliveredAt))} />}
                      </div>
                      {s.deliveryNote && <div className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>{s.deliveryNote}</div>}
                    </div>
                    <Space wrap>
                      {DELIVERABLE.includes(s.status) && !s.deliveredAt && can('fulfilment.manage') && (
                        <Button type="primary" icon={<CarOutlined />} onClick={() => setDeliverFor({ subscriptionId: s.id, customerName: c.name })}>{t.members.delivery.markDelivered}</Button>
                      )}
                      {RUNNING.includes(s.status) && can('subscription.amend') && s.summary.installmentsPaid > 0 && (
                        <Button
                          icon={<FlagOutlined />}
                          onClick={() => setReason({
                            title: t.members.closeEarly.title(c.name),
                            body: t.members.closeEarly.body(formatMoney(s.summary.totalPaid), s.summary.installmentsPaid, s.summary.installmentCount),
                            okText: t.members.closeEarly.ok,
                            danger: false,
                            submit: (r) => subAct.mutateAsync({ id: s.id, action: 'close-early', reason: r }).then(() => message.success(t.members.closeEarly.done), fail),
                          })}
                        >
                          {t.members.closeEarly.action}
                        </Button>
                      )}
                      {s.status === 'PARTIALLY_COMPLETED' && !s.deliveredAt && can('subscription.amend') && (
                        <Button icon={<RollbackOutlined />} onClick={() => setReason({ title: t.members.closeEarly.reopenTitle, body: t.members.closeEarly.reopenBody, okText: t.members.closeEarly.reopen, submit: (r) => subAct.mutateAsync({ id: s.id, action: 'reopen', reason: r }).then(() => message.success(t.members.closeEarly.reopened), fail) })}>{t.members.closeEarly.reopen}</Button>
                      )}
                      {s.deliveredAt && can('fulfilment.manage') && (
                        <Button icon={<RollbackOutlined />} onClick={() => setReason({ title: t.members.delivery.undoTitle, body: t.members.delivery.undoBody, okText: t.members.delivery.undo, submit: (r) => subAct.mutateAsync({ id: s.id, action: 'undeliver', reason: r }).then(() => message.success(t.members.delivery.undone), fail) })}>{t.members.delivery.undo}</Button>
                      )}
                      {s.status === 'PENDING_APPROVAL' && can('subscription.approve') && (
                        <>
                          <Tooltip title={!customerActive ? d.approveCustomerFirst : undefined}>
                            <Button type="primary" icon={<CheckOutlined />} disabled={!customerActive} loading={subAct.isPending} onClick={() => subAct.mutate({ id: s.id, action: 'approve' }, { onSuccess: () => message.success(t.subs.drawer.approved), onError: (e) => message.error(errorMessage(e)) })}>{d.approveApplication}</Button>
                          </Tooltip>
                          <Button danger icon={<CloseOutlined />} onClick={() => setReason({ title: t.subs.drawer.rejectTitle, okText: d.rejectApplication, submit: (r) => subAct.mutateAsync({ id: s.id, action: 'reject', reason: r }).then(() => message.success(t.subs.drawer.rejected), fail) })}>{d.rejectApplication}</Button>
                        </>
                      )}
                      {['ACTIVE', 'SUSPENDED'].includes(s.status) && can('subscription.amend') && (
                        <Button danger icon={<StopOutlined />} onClick={() => setReason({ title: t.subs.drawer.cancelTitle, okText: t.subs.drawer.cancelOk, submit: (r) => subAct.mutateAsync({ id: s.id, action: 'cancel', reason: r }).then(() => message.success(t.subs.drawer.cancelled), fail) })}>{d.cancelPlan}</Button>
                      )}
                      {!hasOpen && customerActive && can('subscription.create') && <Button icon={<PlusOutlined />} onClick={() => onEnroll(c)}>{t.members.addToPlan}</Button>}
                    </Space>
                  </div>
                  {s.statusReason && <p className="dim" style={{ marginTop: 0 }}>{t.subs.drawer.reason(s.statusReason)}</p>}
                  {RUNNING.includes(s.status) && can('fulfilment.manage') && (
                    <p className="dim" style={{ marginTop: 0, fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'baseline' }}>
                      <CarOutlined /> <span>{t.members.delivery.markDelivered}: {t.members.delivery.onlyCompleted}</span>
                    </p>
                  )}
                  <SubscriptionSummary s={s} />
                </>
              )}
            </>
          )}

          <Tabs
            style={{ marginTop: 12 }}
            items={[
              ...(s
                ? [
                    { key: 'emis', label: d.emis, children: <EmiPayments s={s} payments={payments.data?.items ?? []} onRecord={() => onRecord(s.id)} ask={setReason} /> },
                    {
                      key: 'terms', label: d.terms,
                      children: (
                        <div style={{ display: 'grid', gap: 16 }}>
                          <TermsCard terms={s.terms.config.termsAndConditions} compact />
                          <PlanTerms
                            config={s.terms.config}
                            maturityDate={s.terms.maturityDate}
                            goodsValue={s.terms.goodsValue}
                            extra={s.termsAcceptedAt ? [{ key: 'acc', label: t.subs.drawer.termsAccepted, children: formatDateTime(s.termsAcceptedAt) }] : []}
                          />
                        </div>
                      ),
                    },
                  ]
                : []),
              {
                key: 'details', label: d.details,
                children: (
                  <>
                    <Descriptions
                      column={1}
                      size="small"
                      items={[
                        {
                          key: 'e', label: cd.email,
                          children: !c.email ? <span className="dim">{t.customers.noEmail}</span> : (
                            <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
                              {c.email}
                              {c.emailVerifiedAt
                                ? <span style={{ color: 'var(--c-green)', fontWeight: 600, fontSize: 12.5 }}><SafetyCertificateFilled /> {cd.verified}</span>
                                : <span style={{ color: 'var(--c-amber)', fontSize: 12.5 }}><WarningOutlined /> {cd.unverified}</span>}
                            </span>
                          ),
                        },
                        { key: 'm', label: cd.mobile, children: c.mobileNumber ?? '—' },
                        { key: 'a', label: cd.address, children: [c.address, c.city, c.state, c.postalCode].filter(Boolean).join(', ') || '—' },
                        { key: 's', label: cd.via, children: t.customers.source[c.registrationSource] },
                        { key: 'j', label: cd.registered, children: formatDateTime(c.createdAt) },
                        { key: 'ap', label: cd.approved, children: c.approvedAt ? formatDateTime(c.approvedAt) : c.status === 'PENDING_APPROVAL' ? cd.awaitingReview : c.status === 'ACTIVE' ? <span className="dim">{cd.notRequired}</span> : '—' },
                      ]}
                    />
                    {c.verificationHistory.length > 0 && (
                      <>
                        <h4 style={{ margin: '20px 0 12px' }}>{cd.verificationHistory}</h4>
                        <Timeline
                          items={c.verificationHistory.map((e) => ({
                            color: e.eventType === 'OTP_VERIFIED' ? 'green' : e.eventStatus === 'SUCCESS' ? 'blue' : e.eventType === 'VERIFICATION_SKIPPED' ? 'gray' : 'red',
                            content: <span><strong>{t.customers.events[e.eventType] ?? e.eventType}</strong> <span className="dim" style={{ fontSize: 12.5 }}>· {fromNow(e.createdAt)}</span></span>,
                          }))}
                        />
                      </>
                    )}
                  </>
                ),
              },
            ]}
          />
        </>
      )}
      <ReasonModal request={reason} onClose={() => setReason(null)} />
      <DeliverModal request={deliverFor} onClose={() => setDeliverFor(null)} />
    </Drawer>
  );
}
