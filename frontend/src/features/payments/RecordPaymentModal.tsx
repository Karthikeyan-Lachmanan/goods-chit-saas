'use client';

import { CalendarOutlined, CheckCircleFilled, CheckOutlined, ClockCircleOutlined, GiftOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Alert, App, Avatar, DatePicker, Empty, Form, Input, Modal, Segmented, Select, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import type { CollectableEmi, CollectableMember, PaymentMode } from '@/types/api';
import { formatDate, initials } from '@/utils/format';
import { formatMoney } from '@/utils/money';
import { useCollectable, useRecordPayment } from './payments-api';
import { alpha } from '@/utils/color';

const MODES: PaymentMode[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'];
/** Modes where a transaction / cheque number is how the business traces the money. */
const NEEDS_REFERENCE: PaymentMode[] = ['UPI', 'BANK_TRANSFER', 'CHEQUE'];

interface Values {
  subscriptionId: string;
  mode: PaymentMode;
  paidOn: Dayjs;
  reference?: string;
  notes?: string;
}

/** Overdue (due date passed), due this month, or paid in advance. */
function whenOf(dueDate: string, today: string): 'OVERDUE' | 'THIS' | 'ADVANCE' {
  if (dueDate < today) return 'OVERDUE';
  return dueDate.slice(0, 7) === today.slice(0, 7) ? 'THIS' : 'ADVANCE';
}
const WHEN_COLOR = { OVERDUE: '#f87171', THIS: 'var(--violet-2)', ADVANCE: '#22d3ee' } as const;

/** The member being paid for, and the EMIs that can be settled now (pick how many, oldest first). */
function EmiPicker({ m, today, count, onCount }: { m: CollectableMember; today: string; count: number; onCount: (n: number) => void }) {
  const { t } = useI18n();
  const x = t.payments.modal;
  const total = m.payable.slice(0, count).reduce((a, e) => a + Number(e.amount), 0);
  const row = (e: CollectableEmi, n: number) => {
    const on = n < count;
    const when = whenOf(e.dueDate, today);
    return (
      <button
        key={e.installmentId}
        type="button"
        role="checkbox"
        aria-checked={on}
        // Clicking the last selected EMI unselects it; any other selects up to it (EMIs are paid in order).
        onClick={() => onCount(on && n === count - 1 ? Math.max(1, n) : n + 1)}
        style={{
          all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'grid', gridTemplateColumns: '26px 1fr auto', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12,
          background: on ? 'rgb(var(--violet-rgb) / 0.16)' : 'var(--surface-1)', border: `1px solid ${on ? 'rgb(var(--violet-2-rgb) / 0.55)' : 'var(--line)'}`, transition: 'all .15s',
        }}
      >
        <span style={{ width: 22, height: 22, borderRadius: 7, display: 'grid', placeItems: 'center', background: on ? 'linear-gradient(135deg, var(--violet), var(--cyan-2))' : 'transparent', border: on ? 'none' : '1.5px solid rgba(255,255,255,0.3)', color: '#fff', fontSize: 12 }}>
          {on && <CheckOutlined />}
        </span>
        <span style={{ minWidth: 0 }}>
          <span style={{ fontWeight: 700 }}>{x.emiNumber(e.installmentNumber, m.installmentCount)}</span>{' '}
          <span style={{ fontSize: 11.5, fontWeight: 600, padding: '1px 8px', borderRadius: 99, color: WHEN_COLOR[when], background: `${alpha(WHEN_COLOR[when], 0.12)}`, marginLeft: 4 }}>{x.when[when]}</span>
          <span className="dim" style={{ display: 'block', fontSize: 12.5 }}><CalendarOutlined /> {x.due(formatDate(e.dueDate))}</span>
        </span>
        <span style={{ fontWeight: 800, fontSize: 16 }}>{formatMoney(e.amount)}</span>
      </button>
    );
  };
  return (
    <div style={{ padding: 16, borderRadius: 16, background: 'linear-gradient(135deg, rgb(var(--violet-rgb) / 0.14), rgba(34,211,238,0.06))', border: '1px solid rgb(var(--violet-rgb) / 0.3)', marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <Avatar style={{ background: 'linear-gradient(135deg, var(--violet-deep), var(--violet))', fontWeight: 700 }}>{initials(m.customer.name)}</Avatar>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{m.customer.name} <span className="dim mono" style={{ fontSize: 12 }}>{m.customer.customerNumber}</span></div>
          <div className="dim" style={{ fontSize: 12.5 }}><GiftOutlined /> {m.planName} · <span className="mono">{m.subscriptionNumber}</span> · {x.emisPaid(m.installmentsPaid, m.installmentCount)}</div>
        </div>
      </div>
      {m.payable.length ? (
        <>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{x.chooseEmis}</div>
          <div className="dim" style={{ fontSize: 12, marginBottom: 10 }}>{x.chooseHint}</div>
          {/* Long plans can list many future EMIs: keep the picker compact. */}
          <div style={{ display: 'grid', gap: 8, maxHeight: 264, overflowY: 'auto', paddingRight: m.payable.length > 4 ? 4 : 0 }}>{m.payable.map(row)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 14, gap: 12 }}>
            <span className="dim">{x.total(count)}</span>
            <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em' }}>{formatMoney(total)}</span>
          </div>
        </>
      ) : m.upcoming ? (
        <div className="dim"><ClockCircleOutlined /> {x.notYet(m.upcoming.installmentNumber, formatDate(m.upcoming.dueDate))}</div>
      ) : (
        <div style={{ color: 'var(--c-green)', fontWeight: 600 }}><CheckCircleFilled /> {x.allPaid}</div>
      )}
      {m.pending.length > 0 && (
        <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--c-amber)' }}>
          <ClockCircleOutlined /> {x.pending(m.pending.map((p) => `${p.paymentNumber} (EMI ${p.installmentNumber})`).join(', '))}
        </div>
      )}
    </div>
  );
}

/** By default select what is due by the end of this month (at least one EMI). */
function defaultCount(m: CollectableMember, today: string) {
  const n = m.payable.filter((e) => e.dueDate.slice(0, 7) <= today.slice(0, 7)).length;
  return Math.max(1, Math.min(n, m.payable.length));
}

/**
 * Record the payment of one member's next EMI (one EMI per payment).
 * With `subscriptionId` (opened from a customer), that member is fixed and the search is hidden.
 */
export function RecordPaymentModal({ open, onClose, requiresVerification, subscriptionId: fixedId }: { open: boolean; onClose: () => void; requiresVerification: boolean; subscriptionId?: string | null }) {
  const { t } = useI18n();
  const x = t.payments.modal;
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const collectable = useCollectable(fixedId ? '' : debounced, open, fixedId ?? undefined);
  const record = useRecordPayment();
  const subscriptionId = Form.useWatch('subscriptionId', form);
  const mode = Form.useWatch('mode', form) ?? 'CASH';
  /** Remember the chosen member across searches. */
  const [chosen, setChosen] = useState<CollectableMember | null>(null);
  const key = useRef(crypto.randomUUID());
  const [count, setCount] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!open) return;
    key.current = crypto.randomUUID(); // one retry-safe key per dialog
    setChosen(null);
    setSearch('');
    form.resetFields();
    if (fixedId) form.setFieldValue('subscriptionId', fixedId);
  }, [open, form, fixedId]);

  const items = collectable.data?.items ?? [];
  const member = useMemo(() => items.find((m) => m.subscriptionId === subscriptionId) ?? (chosen?.subscriptionId === subscriptionId ? chosen : null), [items, subscriptionId, chosen]);
  const today = collectable.data?.today ?? dayjs().format('YYYY-MM-DD');
  // A new member (or fresh data for them) resets the selection to what is due now.
  const memberKey = member ? `${member.subscriptionId}:${member.payable.map((e) => e.installmentId).join(',')}` : '';
  useEffect(() => {
    if (member) setCount(defaultCount(member, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberKey]);
  const selected = member?.payable.slice(0, count) ?? [];
  const total = selected.reduce((a, e) => a + Number(e.amount), 0);

  const submit = async () => {
    const v = await form.validateFields();
    if (!member || !selected.length) return;
    try {
      const p = await record.mutateAsync({
        subscriptionId: member.subscriptionId,
        installmentIds: selected.map((e) => e.installmentId),
        mode: v.mode,
        paidOn: v.paidOn.format('YYYY-MM-DD'),
        reference: v.reference?.trim() || undefined,
        notes: v.notes?.trim() || undefined,
        idempotencyKey: key.current,
      });
      const n = p.payments.length;
      if (n > 1) message.success(p.status === 'VERIFIED' ? x.recordedMany(n, formatMoney(p.totalAmount)) : x.recordedManyPending(n, formatMoney(p.totalAmount)));
      else message.success(p.status === 'VERIFIED' ? x.recorded(p.paymentNumber) : x.recordedPending(p.paymentNumber));
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Modal
      open={open}
      title={x.title}
      okText={selected.length ? x.ok(formatMoney(total)) : t.payments.record}
      okButtonProps={{ disabled: !selected.length, loading: record.isPending }}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
      width={600}
    >
      <Form form={form} layout="vertical" requiredMark={false} initialValues={{ mode: 'CASH', paidOn: dayjs() }}>
        <Form.Item name="subscriptionId" label={x.member} rules={[{ required: true, message: x.memberRequired }]} hidden={!!fixedId}>
          <Select
            showSearch
            filterOption={false}
            onSearch={setSearch}
            searchValue={search}
            onSelect={(id: string) => {
              setChosen(items.find((m) => m.subscriptionId === id) ?? null);
              setSearch('');
            }}
            loading={collectable.isFetching}
            placeholder={x.memberPlaceholder}
            notFoundContent={collectable.isFetching ? x.searching : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={x.noMembers} />}
            options={items.map((m) => ({
              value: m.subscriptionId,
              label: (
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <strong>{m.customer.name}</strong> <span className="dim mono" style={{ fontSize: 12 }}>{m.customer.customerNumber}</span>
                    <span className="dim" style={{ fontSize: 12 }}> · {m.planName}</span>
                  </span>
                  {m.next ? (
                    <Tag color="purple" style={{ marginInlineEnd: 0 }}>EMI {m.next.installmentNumber} · {formatMoney(m.next.amount)}{m.payable.length > 1 ? ` +${m.payable.length - 1}` : ''}</Tag>
                  ) : m.upcoming ? (
                    <Tag icon={<ClockCircleOutlined />} style={{ marginInlineEnd: 0 }}>{formatDate(m.upcoming.dueDate)}</Tag>
                  ) : <Tag color="green" style={{ marginInlineEnd: 0 }}>✓</Tag>}
                </span>
              ),
            }))}
            labelRender={(o) => (member ? `${member.customer.name} · ${member.customer.customerNumber}` : o.label)}
          />
        </Form.Item>

        {member && <EmiPicker m={member} today={today} count={count} onCount={setCount} />}

        {selected.length > 0 && (
          <>
            <Form.Item name="mode" label={x.mode}>
              <Segmented<PaymentMode> block options={MODES.map((m) => ({ value: m, label: t.payments.modes[m] }))} />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <Form.Item name="paidOn" label={x.paidOn} rules={[{ required: true, message: x.paidOnRequired }]}>
                <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabledDate={(d) => d.isAfter(dayjs(), 'day')} allowClear={false} />
              </Form.Item>
              <Form.Item
                name="reference"
                label={x.reference}
                rules={[{ required: NEEDS_REFERENCE.includes(mode), whitespace: true, message: x.referenceRequired }, { max: 100 }]}
              >
                <Input placeholder={x.referencePlaceholder[mode]} />
              </Form.Item>
            </div>
            <Form.Item name="notes" label={<span>{x.notes} <span className="dim">({t.common.optional})</span></span>} rules={[{ max: 500 }]}>
              <Input.TextArea rows={2} />
            </Form.Item>
            <Alert type={requiresVerification ? 'warning' : 'success'} showIcon icon={<InfoCircleOutlined />} title={requiresVerification ? x.needsVerify : x.countsNow} />
          </>
        )}
      </Form>
    </Modal>
  );
}
