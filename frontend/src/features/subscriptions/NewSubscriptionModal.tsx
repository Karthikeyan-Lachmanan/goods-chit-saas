'use client';

import { ink } from '@/components/common/StatusPill';
import { CalendarOutlined, CheckCircleFilled, GiftOutlined, TeamOutlined, TrophyOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, App, Avatar, Button, DatePicker, Empty, Form, Modal, Select, Skeleton, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCustomers } from '@/features/console/console-api';
import { useCreateSubscription, usePlans } from '@/features/plans/plans-api';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import type { CustomerStatus, PlanListItem } from '@/types/api';
import { formatDate, initials } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import { alpha } from '@/utils/color';

export interface EnrollCustomer {
  id: string;
  name: string;
  customerNumber: string;
  status: CustomerStatus;
}

interface Values {
  customerIds: string[];
  planId: string;
  startDate?: Dayjs;
}

const ACCENTS = ['var(--violet)', '#22d3ee', 'var(--pink-2)', '#34d399', '#fbbf24'];

/** One-line plan figures: ₹1,000/month × 12 · chit value ₹14,000. */
function PlanTile({ plan, selected, onSelect, index }: { plan: PlanListItem; selected: boolean; onSelect: () => void; index: number }) {
  const { t } = useI18n();
  const v = plan.published!;
  const accent = ACCENTS[index % ACCENTS.length]!;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{
        all: 'unset', cursor: 'pointer', display: 'grid', gridTemplateColumns: '40px 1fr auto', gap: 12, alignItems: 'center',
        padding: '12px 14px', borderRadius: 14, transition: 'all .18s ease',
        background: selected ? `${alpha(accent, 0.12)}` : 'var(--surface-1)',
        border: `1px solid ${selected ? accent : 'var(--line)'}`,
        boxShadow: selected ? `0 10px 30px -18px ${accent}` : undefined,
      }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: `${alpha(accent, 0.15)}`, color: ink(accent), fontSize: 18 }}>
        {selected ? <CheckCircleFilled /> : <GiftOutlined />}
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{plan.planName}</span>
        <span className="dim" style={{ fontSize: 12.5 }}>
          {formatMoney(v.defaultInstallmentAmount)}{v.installmentFrequency === 'MONTHLY' ? t.enroll.perMonth : ''} × {v.installmentCount}
          {v.firstDueDate && v.scheduleType === 'FIXED_DATES' && t.enroll.from(dayjs(v.firstDueDate).format('MMM YYYY'))}
        </span>
      </span>
      <span style={{ textAlign: 'right' }}>
        <span style={{ display: 'block', fontWeight: 800, color: v.maturityValue ? 'var(--c-green)' : undefined }}>{formatMoney(v.maturityValue ?? v.totalValue)}</span>
        <span className="dim" style={{ fontSize: 11.5 }}>{v.maturityValue ? t.enroll.chitValue : t.enroll.total}</span>
      </span>
    </button>
  );
}

function PlanSummary({ plan, members }: { plan: PlanListItem; members: number }) {
  const { t } = useI18n();
  const e = t.enroll;
  const v = plan.published!;
  return (
    <div style={{ padding: 14, borderRadius: 14, background: 'linear-gradient(135deg, rgba(52,211,153,0.12), rgb(var(--violet-rgb) / 0.08))', border: '1px solid rgba(52,211,153,0.25)', display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <strong>{plan.planName}</strong>
        <Tag icon={<TeamOutlined />} style={{ marginInlineEnd: 0 }}>{e.alreadyJoined(plan.subscriptions.total)}</Tag>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
        <span><CalendarOutlined className="dim" /> {formatMoney(v.defaultInstallmentAmount)} × {v.installmentCount} = {formatMoney(v.totalValue)}</span>
        {v.firstDueDate && v.scheduleType === 'FIXED_DATES' && <span className="dim">{e.firstEmi(formatDate(v.firstDueDate))}</span>}
        {v.maturityValue && (
          <span><TrophyOutlined style={{ color: 'var(--c-green)' }} /> <strong style={{ color: 'var(--c-green)' }}>{formatMoney(v.maturityValue)}</strong>{v.bonusAmount && <span className="dim">{e.inclBonus(formatMoney(v.bonusAmount))}</span>}</span>
        )}
      </div>
      {members > 1 && <div className="dim" style={{ fontSize: 12.5 }}>{e.eachGets(members)}</div>}
    </div>
  );
}

/**
 * Staff enrolment: add customers to a chit plan. Active immediately.
 * - `customer` fixed: pick the plan ("Add to plan" from a customer).
 * - `plan` fixed: pick one or more customers ("Add members" from a plan).
 * - neither: pick both.
 */
export function NewSubscriptionModal({
  open,
  onClose,
  onCreated,
  customer,
  planId: fixedPlanId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (subscriptionId: string) => void;
  customer?: EnrollCustomer | null;
  planId?: string | null;
}) {
  const { message } = App.useApp();
  const { t } = useI18n();
  const e = t.enroll;
  const [form] = Form.useForm<Values>();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  /** One idempotency key per customer per dialog session: a retry never double-enrolls. */
  const keys = useRef<Record<string, string>>({});
  const [failures, setFailures] = useState<{ name: string; error: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const customers = useCustomers({ page: 1, pageSize: 30, status: 'ACTIVE', search: debounced || undefined }, open && !customer);
  const plans = usePlans({ status: 'ACTIVE' }, open);
  const create = useCreateSubscription();
  const planId = Form.useWatch('planId', form) ?? fixedPlanId ?? undefined;
  const selectedIds = Form.useWatch('customerIds', form) ?? [];
  const openPlans = useMemo(() => (plans.data ?? []).filter((p) => p.published?.enrollmentOpen), [plans.data]);
  const plan = useMemo(() => plans.data?.find((p) => p.id === planId), [plans.data, planId]);
  // Remember names of chosen customers across searches.
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    if (!open) return;
    keys.current = {};
    setFailures([]);
    setSearch('');
    form.setFieldsValue({ customerIds: customer ? [customer.id] : [], planId: fixedPlanId ?? undefined });
    if (customer) setNames({ [customer.id]: customer.name });
  }, [open, customer, fixedPlanId, form]);

  const keyFor = (customerId: string) => (keys.current[customerId] ??= crypto.randomUUID());

  const submit = async () => {
    const v = await form.validateFields();
    const ids = customer ? [customer.id] : v.customerIds;
    const pid = fixedPlanId ?? v.planId;
    setSaving(true);
    setFailures([]);
    const failed: { id: string; name: string; error: string }[] = [];
    let lastId: string | null = null;
    for (const id of ids) {
      try {
        const s = await create.mutateAsync({ customerId: id, planId: pid, startDate: v.startDate?.format('YYYY-MM-DD'), idempotencyKey: keyFor(id) });
        lastId = s.id;
      } catch (e) {
        failed.push({ id, name: names[id] ?? t.enroll.customer, error: errorMessage(e) });
      }
    }
    setSaving(false);
    const ok = ids.length - failed.length;
    const planName = plan?.planName ?? e.thePlan;
    const succeeded = ids.filter((i) => !failed.some((f) => f.id === i));
    if (ok) message.success(ok === 1 ? e.addedOne(names[succeeded[0]!] ?? e.customer, planName) : e.addedMany(ok, planName));
    if (failed.length) {
      setFailures(failed);
      form.setFieldValue('customerIds', failed.map((f) => f.id));
      return;
    }
    onClose();
    if (lastId && ids.length === 1) onCreated?.(lastId);
  };

  const customerOptions = (customers.data?.items ?? []).map((c) => {
    const open = c.plans?.find((p) => p.status !== 'COMPLETED');
    return {
      value: c.id,
      label: c.name,
      disabled: !!open,
      searchLabel: `${c.name} ${c.customerNumber} ${c.mobileNumber ?? ''}`,
      render: (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar size={26} style={{ background: 'linear-gradient(135deg, var(--violet-deep), var(--violet))', fontSize: 11, fontWeight: 700, flex: 'none' }}>{initials(c.name)}</Avatar>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ fontWeight: 600 }}>{c.name}</span> <span className="dim mono" style={{ fontSize: 12 }}>{c.customerNumber}</span>
            {c.mobileNumber && <span className="dim" style={{ fontSize: 12 }}> · {c.mobileNumber}</span>}
          </span>
          {open ? <Tag color="gold" style={{ marginInlineEnd: 0 }}>{e.inPlan(open.planName)}</Tag> : null}
        </div>
      ),
    };
  });

  const count = customer ? 1 : selectedIds.length;
  const ineligible = customer && customer.status !== 'ACTIVE';

  return (
    <Modal
      open={open}
      title={customer ? e.titleCustomer(customer.name) : fixedPlanId && plan ? e.titlePlan(plan.planName) : e.title}
      okText={count > 1 ? e.okMany(count) : e.ok}
      onOk={submit}
      okButtonProps={{ loading: saving, disabled: !!ineligible || !openPlans.length }}
      onCancel={onClose}
      destroyOnHidden
      width={620}
    >
      <p className="dim" style={{ marginTop: 0 }}>{e.lead}</p>
      {ineligible && <Alert type="warning" showIcon style={{ marginBottom: 14 }} title={e.ineligible(customer.name, t.common.status[customer.status] ?? customer.status)} description={e.ineligibleHint} />}
      {failures.length > 0 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 14 }}
          title={e.failed(failures.length)}
          description={<ul style={{ margin: 0, paddingLeft: 18 }}>{failures.map((f, i) => <li key={i}><strong>{f.name}</strong>: {f.error}</li>)}</ul>}
        />
      )}
      <Form form={form} layout="vertical" requiredMark={false}>
        {customer ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--surface-2)', marginBottom: 18 }}>
            <Avatar style={{ background: 'linear-gradient(135deg, var(--violet-deep), var(--violet))', fontWeight: 700 }}>{initials(customer.name)}</Avatar>
            <div><div style={{ fontWeight: 700 }}>{customer.name}</div><div className="dim mono" style={{ fontSize: 12 }}>{customer.customerNumber}</div></div>
          </div>
        ) : (
          <Form.Item name="customerIds" label={<span><UserOutlined /> {e.customers}</span>} rules={[{ required: true, type: 'array', min: 1, message: e.chooseCustomer }]} extra={e.customersHint}>
            <Select
              mode="multiple"
              showSearch
              filterOption={false}
              onSearch={setSearch}
              searchValue={search}
              onSelect={(id: string) => {
                const c = customers.data?.items.find((x) => x.id === id);
                if (c) setNames((n) => ({ ...n, [id]: c.name }));
                setSearch('');
              }}
              loading={customers.isFetching}
              placeholder={e.searchCustomers}
              notFoundContent={customers.isFetching ? e.searching : e.noCustomers}
              options={customerOptions.map(({ value, label, disabled }) => ({ value, label, disabled }))}
              optionRender={(o) => customerOptions.find((x) => x.value === o.value)?.render ?? o.label}
              labelRender={(o) => names[o.value as string] ?? o.label}
              maxTagCount="responsive"
            />
          </Form.Item>
        )}

        {fixedPlanId ? (
          plan ? <div style={{ marginBottom: 14 }}><PlanSummary plan={plan} members={count} /></div> : plans.isLoading ? <Skeleton active paragraph={{ rows: 2 }} /> : (
            <Alert type="warning" showIcon style={{ marginBottom: 14 }} title={e.notOpenTitle} description={e.notOpenBody} />
          )
        ) : (
          <Form.Item name="planId" label={<span><GiftOutlined /> {e.chitPlan}</span>} rules={[{ required: true, message: e.choosePlan }]}>
            {plans.isLoading ? (
              <Skeleton active paragraph={{ rows: 3 }} />
            ) : !openPlans.length ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={e.noOpenPlans}>
                <Link href="/console/plans/new"><Button type="primary">{e.createPlan}</Button></Link>
              </Empty>
            ) : (
              <PlanPicker plans={openPlans} />
            )}
          </Form.Item>
        )}
        {!fixedPlanId && plan && <div style={{ marginBottom: 14 }}><PlanSummary plan={plan} members={count} /></div>}

        {plan?.published?.scheduleType === 'FROM_ENROLLMENT' && (
          <Form.Item name="startDate" label={e.scheduleStarts} initialValue={dayjs()} extra={e.scheduleStartsHint}>
            <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

/** Form control: a scrollable list of plan tiles. */
function PlanPicker({ plans, value, onChange }: { plans: PlanListItem[]; value?: string; onChange?: (id: string) => void }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t.enroll.chitPlan} style={{ display: 'grid', gap: 8, maxHeight: 300, overflowY: 'auto', paddingRight: 4 }}>
      {plans.map((p, i) => <PlanTile key={p.id} plan={p} index={i} selected={value === p.id} onSelect={() => onChange?.(p.id)} />)}
    </div>
  );
}
