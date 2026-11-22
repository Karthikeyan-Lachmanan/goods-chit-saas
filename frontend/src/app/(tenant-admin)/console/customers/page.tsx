'use client';

import {
  CarOutlined, CheckOutlined, ClockCircleOutlined, FlagOutlined, CloseOutlined, GiftOutlined, MoreOutlined, PlusOutlined, SearchOutlined, TeamOutlined, UserAddOutlined,
  WalletOutlined, WarningOutlined,
} from '@ant-design/icons';
import { App, Avatar, Button, Col, Divider, Dropdown, Empty, Form, Grid, Input, Modal, Pagination, Progress, Row, Segmented, Select, Skeleton, Table, Tooltip } from 'antd';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { StatCard } from '@/components/dashboard/StatCard';
import { Splash } from '@/components/layouts/Splash';
import { useCreateCustomer, useCustomerDecision, type CustomerInput } from '@/features/console/console-api';
import { SignupLinkButton } from '@/features/customers/SignupLink';
import { CustomerForm, ReasonModal, type ReasonRequest } from '@/features/members/CustomerForm';
import { DeliverModal, type DeliverRequest } from '@/features/members/DeliverModal';
import { MemberDrawer } from '@/features/members/MemberDrawer';
import { useMembers, useMemberStats } from '@/features/members/members-api';
import { RecordPaymentModal } from '@/features/payments/RecordPaymentModal';
import { useCreateSubscription, usePlans, useSubscriptionAction } from '@/features/plans/plans-api';
import { NewSubscriptionModal, type EnrollCustomer } from '@/features/subscriptions/NewSubscriptionModal';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { Customer, MemberRow, MemberView } from '@/types/api';
import { formatDate, initials } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import { alpha } from '@/utils/color';

const VIEWS: MemberView[] = ['MEMBERS', 'PENDING', 'DUE', 'VERIFY', 'DELIVER', 'NO_PLAN', 'SUSPENDED', 'ALL'];
const OPEN = ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED'];
const RUNNING = ['ACTIVE', 'DEFAULTED', 'SUSPENDED'];
const DELIVERABLE = ['COMPLETED', 'PARTIALLY_COMPLETED'];

/** Filters live in the URL so a view can be bookmarked or opened from a plan (?planId=). */
function useUrlFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (k: string) => params.get(k) ?? undefined;
  const filters = {
    period: get('period') ?? 'current',
    view: (get('view') ?? 'MEMBERS') as MemberView,
    planId: get('planId'),
    search: get('q') ?? '',
    page: Number(get('page') ?? 1),
    pageSize: Number(get('pageSize') ?? 20),
  };
  const set = (patch: Record<string, string | number | undefined | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      const isDefault = (k === 'period' && v === 'current') || (k === 'view' && v === 'MEMBERS');
      if (v === undefined || v === null || v === '' || isDefault) next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in patch)) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return { filters, set };
}

function PlanCell({ m }: { m: MemberRow }) {
  const { t } = useI18n();
  const x = t.members;
  const p = m.plan;
  if (!p) {
    return (
      <span className="dim">
        {x.noPlan}
        {m.planCount > 0 && <span style={{ display: 'block', fontSize: 12 }}>{x.otherPlans(m.planCount)}</span>}
      </span>
    );
  }
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><GiftOutlined style={{ color: 'var(--c-violet)' }} /> {p.planName}</div>
      <div className="dim" style={{ fontSize: 12 }}>
        <span className="mono">{p.subscriptionNumber}</span> · {formatDate(p.startDate)} – {formatDate(p.maturityDate)}
      </div>
    </div>
  );
}

function ProgressCell({ m }: { m: MemberRow }) {
  const { t } = useI18n();
  const x = t.members;
  const p = m.plan;
  if (!p || p.status === 'PENDING_APPROVAL' || p.status === 'DRAFT') return <span className="dim">—</span>;
  const s = p.summary;
  const pct = s.installmentCount ? Math.round((s.installmentsPaid / s.installmentCount) * 100) : 0;
  return (
    <div style={{ minWidth: 0 }}>
      <Progress percent={pct} size="small" showInfo={false} strokeColor={{ from: 'var(--violet)', to: 'var(--cyan-2)' }} style={{ margin: 0 }} />
      <div style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <span>{x.paid(s.installmentsPaid, s.installmentCount)}</span>
        {s.overdueCount > 0 ? (
          <span style={{ color: 'var(--c-red)', fontWeight: 600 }}><WarningOutlined /> {x.overdue(s.overdueCount)}</span>
        ) : p.status === 'COMPLETED' ? (
          <span style={{ color: 'var(--c-green)' }}>{x.completedOn}</span>
        ) : p.status === 'PARTIALLY_COMPLETED' ? (
          <span style={{ color: 'var(--c-violet)' }}>{x.closeEarly.closedEarly} · {formatMoney(s.totalPaid)}</span>
        ) : s.nextInstallment ? (
          <span className="dim">{x.next(formatDate(s.nextInstallment.dueDate))}</span>
        ) : null}
      </div>
    </div>
  );
}

function CustomersInner() {
  const { can } = useAuth();
  const { t } = useI18n();
  const x = t.members;
  const c = t.customers;
  const { message } = App.useApp();
  const { filters: f, set } = useUrlFilters();
  const [searchInput, setSearchInput] = useState(f.search);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [enrollFor, setEnrollFor] = useState<EnrollCustomer | null>(null);
  const [collect, setCollect] = useState<{ open: boolean; subscriptionId: string | null }>({ open: false, subscriptionId: null });
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const [deliverFor, setDeliverFor] = useState<DeliverRequest | null>(null);
  const canEnroll = can('subscription.create');
  const canDeliver = can('fulfilment.manage');
  const screens = Grid.useBreakpoint();
  // Before the first measurement `md` is undefined; treat that as desktop to avoid a layout flash.
  const isMobile = screens.md === false;

  const stats = useMemberStats(f.period);
  const list = useMembers({ page: f.page, pageSize: f.pageSize, period: f.period, view: f.view, planId: f.planId, search: f.search || undefined });
  const plans = usePlans({});
  const decide = useCustomerDecision();
  const subAct = useSubscriptionAction();
  const create = useCreateCustomer();
  const enroll = useCreateSubscription();
  const [createForm] = Form.useForm<CustomerInput & { planId?: string }>();
  const s = stats.data;
  const requiresVerification = s?.requiresVerification ?? false;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== f.search) set({ q: searchInput.trim() });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const fail = (e: unknown) => { message.error(errorMessage(e)); throw e; };
  const periodLabel = f.period === 'current' ? x.current : f.period === 'all' ? x.allYears : x.season(Number(f.period));
  const years = s?.years ?? [];
  const periodOptions = [
    { value: 'current', label: x.current },
    ...[...new Set([...years, ...(/^\d{4}$/.test(f.period) ? [Number(f.period)] : [])])].sort((a, b) => b - a).map((y) => ({ value: String(y), label: x.season(y) })),
    { value: 'all', label: x.allYears },
  ];

  const openPlans = usePlans({ status: 'ACTIVE' }, creating && canEnroll);
  const submitCreate = async () => {
    const { planId, ...v } = await createForm.validateFields();
    let cu: Customer;
    try {
      cu = await create.mutateAsync(v);
    } catch (e) {
      message.error(errorMessage(e));
      return;
    }
    setCreating(false);
    createForm.resetFields();
    if (!planId) {
      message.success(c.create.added(cu.name, cu.customerNumber));
      return;
    }
    const planName = openPlans.data?.find((p) => p.id === planId)?.planName ?? c.create.thePlan;
    try {
      await enroll.mutateAsync({ customerId: cu.id, planId, idempotencyKey: crypto.randomUUID() });
      message.success(c.create.addedAndJoined(cu.name, cu.customerNumber, planName));
    } catch (e) {
      // The customer exists; offer the plan step again instead of losing it.
      message.warning(c.create.addedNotJoined(cu.name, planName, errorMessage(e)));
      setEnrollFor(cu);
    }
  };

  const approveCustomer = (m: MemberRow) =>
    decide.mutate({ id: m.id, action: 'approve' }, { onSuccess: () => message.success(c.approved(m.name)), onError: (e) => message.error(errorMessage(e)) });
  const approvePlan = (m: MemberRow) =>
    subAct.mutate({ id: m.plan!.subscriptionId, action: 'approve' }, { onSuccess: () => message.success(t.subs.drawer.approved), onError: (e) => message.error(errorMessage(e)) });
  const decision = (m: MemberRow, action: 'reject' | 'suspend' | 'reactivate') =>
    setReason({
      title: { reject: c.decision.rejectTitle(m.name), suspend: c.decision.suspendTitle(m.name), reactivate: c.decision.reactivateTitle(m.name) }[action],
      body: action === 'reactivate' ? c.decision.canSignIn : c.decision.signedOut,
      okText: { reject: c.decision.reject, suspend: c.decision.suspend, reactivate: c.decision.reactivate }[action],
      danger: action !== 'reactivate',
      submit: (r) => decide.mutateAsync({ id: m.id, action, reason: r }).then(() => message.success({ reject: c.decision.rejected, suspend: c.decision.suspended, reactivate: c.decision.reactivated }[action]), fail),
    });

  const closeEarly = (m: MemberRow) => {
    const p = m.plan!;
    setReason({
      title: x.closeEarly.title(m.name),
      body: x.closeEarly.body(formatMoney(p.summary.totalPaid), p.summary.installmentsPaid, p.summary.installmentCount),
      okText: x.closeEarly.ok,
      danger: false,
      submit: (r) => subAct.mutateAsync({ id: p.subscriptionId, action: 'close-early', reason: r }).then(() => message.success(x.closeEarly.done), fail),
    });
  };

  const customerCell = (m: MemberRow) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
      <Avatar size={38} style={{ background: 'linear-gradient(135deg, var(--violet-deep), var(--violet))', fontWeight: 700, flex: 'none' }}>{initials(m.name)}</Avatar>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
        <div className="dim" style={{ fontSize: 12 }}><span className="mono">{m.customerNumber}</span> · {m.mobileNumber ?? '—'}</div>
      </div>
    </div>
  );

  const statusPills = (m: MemberRow) => (
    <>
      {m.status !== 'ACTIVE' && <StatusPill status={m.status} pulse={m.status === 'PENDING_APPROVAL'} />}
      {m.plan ? <StatusPill status={m.plan.status} pulse={m.plan.status === 'PENDING_APPROVAL'} /> : m.status === 'ACTIVE' ? <StatusPill status={m.status} /> : null}
      {/* The delivery date is shown as text (not only a tooltip) so it is readable on touch screens. */}
      {m.plan?.deliveredAt && <StatusPill status="DELIVERED" label={x.delivery.deliveredOn(formatDate(m.plan.deliveredAt))} />}
    </>
  );

  /** Row actions. `wrap` lays them out for the mobile card (wrapping, larger tap targets). */
  const rowActions = (m: MemberRow, wrap: boolean) => {
    const p = m.plan;
    const size = wrap ? 'middle' : 'small';
    const hasOpen = !!p && OPEN.includes(p.status);
    const toDeliver = canDeliver && !!p && DELIVERABLE.includes(p.status) && !p.deliveredAt;
    const canClose = can('subscription.amend') && !!p && RUNNING.includes(p.status) && p.summary.installmentsPaid > 0;
    const menu = [
      ...(toDeliver ? [{ key: 'd', icon: <CarOutlined />, label: x.delivery.markDelivered, onClick: () => setDeliverFor({ subscriptionId: p!.subscriptionId, customerName: m.name }) }] : []),
      ...(canClose ? [{ key: 'pc', icon: <FlagOutlined />, label: x.closeEarly.action, onClick: () => closeEarly(m) }] : []),
      ...(canEnroll && m.status === 'ACTIVE' && !hasOpen ? [{ key: 'enroll', icon: <PlusOutlined />, label: x.addToPlan, onClick: () => setEnrollFor(m) }] : []),
      ...(can('customer.update') && m.status === 'ACTIVE' ? [{ key: 's', danger: true, label: c.suspend, onClick: () => decision(m, 'suspend') }] : []),
      ...(can('customer.update') && m.status === 'SUSPENDED' ? [{ key: 'r', label: c.reactivate, onClick: () => decision(m, 'reactivate') }] : []),
    ];
    const buttons = [
      ...(m.status === 'PENDING_APPROVAL' && can('customer.approve')
        ? [
            <Button key="ap" size={size} type="primary" icon={<CheckOutlined />} loading={decide.isPending && decide.variables?.id === m.id} onClick={() => approveCustomer(m)}>{x.approve}</Button>,
            <Button key="rj" size={size} danger icon={<CloseOutlined />} aria-label={c.rejectName(m.name)} onClick={() => decision(m, 'reject')} />,
          ]
        : p?.status === 'PENDING_APPROVAL' && can('subscription.approve') && m.status === 'ACTIVE'
          ? [<Button key="app" size={size} type="primary" icon={<CheckOutlined />} loading={subAct.isPending && subAct.variables?.id === p.subscriptionId} onClick={() => approvePlan(m)}>{x.approvePlan}</Button>]
          : []),
      ...(p && p.pendingPayments > 0 && can('payment.verify')
        ? [<Button key="v" size={size} onClick={() => setOpenId(m.id)} style={{ borderColor: alpha('var(--c-cyan)', 0.5), color: 'var(--c-cyan)' }}>{x.verifyCount(p.pendingPayments)}</Button>]
        : []),
      ...(p?.next && can('payment.record')
        ? [
            <Button key="col" size={size} type={p.summary.overdueCount > 0 ? 'primary' : 'default'} icon={<WalletOutlined />} onClick={() => setCollect({ open: true, subscriptionId: p.subscriptionId })}>
              {x.collect(formatMoney(p.next.amount))}
            </Button>,
          ]
        : []),
      ...(toDeliver
        ? [<Button key="del" size={size} type="primary" icon={<CarOutlined />} onClick={() => setDeliverFor({ subscriptionId: p!.subscriptionId, customerName: m.name })}>{wrap ? x.delivery.markDelivered : x.delivery.markShort}</Button>]
        : []),
      ...(!p && canEnroll && m.status === 'ACTIVE' ? [<Button key="en" size={size} icon={<PlusOutlined />} onClick={() => setEnrollFor(m)}>{x.addToPlan}</Button>] : []),
    ];
    if (!buttons.length && !menu.length) return null;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        style={wrap ? { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } : { display: 'inline-flex', gap: 6, whiteSpace: 'nowrap' }}
      >
        {buttons}
        {menu.length > 0 && (
          <Dropdown trigger={['click']} menu={{ items: menu }}>
            <Button size={size} type="text" icon={<MoreOutlined />} aria-label={c.actionsFor(m.name)} style={wrap ? { marginLeft: 'auto' } : undefined} />
          </Dropdown>
        )}
      </div>
    );
  };

  const badge = (n: number | undefined, tone: string) =>
    n ? <span style={{ marginLeft: 6, padding: '0 7px', borderRadius: 99, background: tone, color: '#140f00', fontWeight: 700, fontSize: 11.5 }}>{n}</span> : null;
  const BADGE_TONE: Partial<Record<MemberView, string>> = { PENDING: '#fbbf24', DUE: '#f87171', VERIFY: '#22d3ee', DELIVER: '#34d399' };

  return (
    <>
      <PageHeader
        title={c.title}
        subtitle={x.subtitle}
        actions={
          <>
            <SignupLinkButton label={c.signupLink} />
            {can('payment.record') && <Button icon={<WalletOutlined />} onClick={() => setCollect({ open: true, subscriptionId: null })}>{x.recordPayment}</Button>}
            {can('customer.create') && <Button type="primary" icon={<UserAddOutlined />} onClick={() => setCreating(true)}>{c.add}</Button>}
          </>
        }
      />
      <Stagger>
        <Row gutter={[18, 18]} style={{ marginBottom: 18 }}>
          <Col xs={12} xl={6}><StatCard label={x.stats.members} value={s?.counts.MEMBERS} icon={<TeamOutlined />} tone="violet" loading={stats.isLoading} hint={x.stats.membersHint(periodLabel)} /></Col>
          <Col xs={12} xl={6}><StatCard label={x.stats.pending} value={s?.counts.PENDING} icon={<ClockCircleOutlined />} tone="amber" loading={stats.isLoading} hint={x.stats.pendingHint} /></Col>
          <Col xs={12} xl={6}><StatCard label={x.stats.due} value={s?.counts.DUE} icon={<WarningOutlined />} tone="pink" loading={stats.isLoading} hint={x.stats.dueHint} /></Col>
          <Col xs={12} xl={6}>
            <StatCard
              label={x.stats.collected}
              value={s ? Number(s.collectedThisMonth.amount) : undefined}
              format={(n) => formatMoney(Math.round(n))}
              icon={<WalletOutlined />}
              tone="emerald"
              loading={stats.isLoading}
              hint={s && (s.pendingVerification.count > 0 ? <span style={{ color: 'var(--c-amber)' }}>{x.stats.toVerify(s.pendingVerification.count)}</span> : x.stats.collectedHint(s.collectedThisMonth.count))}
            />
          </Col>
        </Row>

        <GlassCard padding={0}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', padding: isMobile ? 12 : 18 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', width: isMobile ? '100%' : undefined }}>
              <Input allowClear prefix={<SearchOutlined className="dim" />} placeholder={c.search} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} style={{ width: isMobile ? '100%' : 280 }} aria-label={c.searchLabel} />
              <Tooltip title={x.periodHint}>
                <Select value={f.period} onChange={(v) => set({ period: v })} options={periodOptions} style={isMobile ? { flex: '1 1 140px', minWidth: 0 } : { width: 170 }} aria-label={x.period} />
              </Tooltip>
              <Select
                allowClear
                value={f.planId}
                onChange={(v) => set({ planId: v })}
                placeholder={x.allPlans}
                loading={plans.isLoading}
                showSearch
                optionFilterProp="label"
                popupMatchSelectWidth={false}
                options={(plans.data ?? []).map((p) => ({
                  value: p.id,
                  // The EMI tells apart plans with similar names (e.g. a ₹300 vs ₹3,000 scheme).
                  label: p.published
                    ? `${p.planName} · ${formatMoney(p.published.defaultInstallmentAmount)}${p.published.installmentFrequency === 'MONTHLY' ? t.enroll.perMonth : ''}`
                    : p.planName,
                }))}
                style={isMobile ? { flex: '1 1 140px', minWidth: 0 } : { width: 260 }}
                aria-label={x.col.plan}
              />
            </div>
          </div>
          {/* Tabs scroll sideways on narrow screens instead of squeezing. */}
          <div style={{ padding: isMobile ? '0 12px 14px' : '0 18px 14px', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <Segmented<MemberView>
              value={f.view}
              onChange={(v) => set({ view: v })}
              options={VIEWS.map((v) => ({ value: v, label: <span>{x.views[v]}{BADGE_TONE[v] ? badge(s?.counts[v], BADGE_TONE[v]!) : <span className="dim" style={{ marginLeft: 6, fontSize: 12 }}>{s?.counts[v] ?? ''}</span>}</span> }))}
            />
          </div>
          {isMobile ? (
            <div style={{ padding: '0 12px 14px' }}>
              {list.isFetching && !list.data ? (
                <Skeleton active paragraph={{ rows: 6 }} style={{ padding: 6 }} />
              ) : !list.data?.items.length ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={f.search ? x.noMatch : x.emptyByView[f.view]} style={{ margin: '24px 0' }} />
              ) : (
                <div role="list" style={{ display: 'grid', gap: 10 }}>
                  {list.data.items.map((m) => (
                    <div
                      key={m.id}
                      role="listitem"
                      tabIndex={0}
                      onClick={() => setOpenId(m.id)}
                      onKeyDown={(e) => e.key === 'Enter' && setOpenId(m.id)}
                      style={{ padding: 14, borderRadius: 14, background: 'var(--surface-1)', border: '1px solid var(--line)', cursor: 'pointer', display: 'grid', gap: 10, minWidth: 0 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>{customerCell(m)}</div>
                        {m.plan && <strong style={{ whiteSpace: 'nowrap' }}>{formatMoney(m.plan.maturityValue ?? m.plan.agreedTotalValue)}</strong>}
                      </div>
                      <PlanCell m={m} />
                      {m.plan && <ProgressCell m={m} />}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{statusPills(m)}</div>
                      {rowActions(m, true)}
                    </div>
                  ))}
                </div>
              )}
              {(list.data?.total ?? 0) > f.pageSize && (
                <Pagination simple style={{ marginTop: 14, textAlign: 'center' }} current={f.page} pageSize={f.pageSize} total={list.data?.total} onChange={(p) => set({ page: p })} />
              )}
            </div>
          ) : (
            <Table<MemberRow>
              rowKey="id"
              loading={list.isFetching && !list.data}
              dataSource={list.data?.items}
              scroll={{ x: 1180 }}
              onRow={(m) => ({ onClick: () => setOpenId(m.id), style: { cursor: 'pointer' } })}
              pagination={{
                current: f.page, pageSize: f.pageSize, total: list.data?.total, showSizeChanger: true, pageSizeOptions: [20, 50, 100],
                onChange: (p, ps) => set({ page: p, pageSize: ps }), showTotal: (n) => c.count(n), style: { padding: '0 18px' },
              }}
              locale={{ emptyText: f.search ? x.noMatch : x.emptyByView[f.view] }}
              columns={[
                { title: x.col.customer, key: 'c', width: 260, render: (_, m) => customerCell(m) },
                { title: x.col.plan, key: 'plan', width: 260, render: (_, m) => <PlanCell m={m} /> },
                { title: x.col.progress, key: 'progress', width: 170, render: (_, m) => <ProgressCell m={m} /> },
                {
                  title: x.col.value, key: 'value', width: 130, align: 'right',
                  render: (_, m) => (m.plan ? <strong>{formatMoney(m.plan.maturityValue ?? m.plan.agreedTotalValue)}</strong> : <span className="dim">—</span>),
                },
                { title: x.col.status, key: 'status', width: 170, render: (_, m) => <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>{statusPills(m)}</div> },
                { key: 'actions', width: 230, align: 'right', fixed: 'right', render: (_, m) => rowActions(m, false) },
              ]}
            />
          )}
        </GlassCard>
      </Stagger>

      <MemberDrawer id={openId} onClose={() => setOpenId(null)} onEnroll={setEnrollFor} onRecord={(subscriptionId) => setCollect({ open: true, subscriptionId })} />
      <NewSubscriptionModal open={!!enrollFor} customer={enrollFor} onClose={() => setEnrollFor(null)} />
      <RecordPaymentModal open={collect.open} subscriptionId={collect.subscriptionId} requiresVerification={requiresVerification} onClose={() => setCollect({ open: false, subscriptionId: null })} />
      <ReasonModal request={reason} onClose={() => setReason(null)} />
      <DeliverModal request={deliverFor} onClose={() => setDeliverFor(null)} />

      <Modal open={creating} title={c.create.title} okText={c.create.ok} onOk={submitCreate} okButtonProps={{ loading: create.isPending || enroll.isPending }} onCancel={() => setCreating(false)} destroyOnHidden width={560}>
        <p className="dim" style={{ marginTop: 0 }}>{c.create.lead}</p>
        <Form form={createForm} layout="vertical" requiredMark={false}>
          <CustomerForm />
          {canEnroll && (
            <>
              <Divider style={{ margin: '4px 0 16px' }} />
              <Form.Item name="planId" label={<span><GiftOutlined /> {c.create.enroll} <span className="dim">({t.common.optional})</span></span>} extra={c.create.enrollHint}>
                <Select
                  allowClear
                  loading={openPlans.isLoading}
                  placeholder={c.create.choosePlan}
                  options={(openPlans.data ?? []).filter((p) => p.published?.enrollmentOpen).map((p) => ({
                    value: p.id,
                    label: c.create.planOption(p.planName, formatMoney(p.published!.defaultInstallmentAmount), p.published!.installmentCount, p.published!.maturityValue ? formatMoney(p.published!.maturityValue) : null),
                  }))}
                  notFoundContent={c.create.noOpenPlans}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </>
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<Splash />}>
      <CustomersInner />
    </Suspense>
  );
}
