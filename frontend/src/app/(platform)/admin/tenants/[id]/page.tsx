'use client';

import { ArrowLeftOutlined, DownOutlined, EditOutlined, GlobalOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { App, Avatar, Button, Col, Descriptions, Dropdown, Form, Input, Modal, Result, Row, Skeleton } from 'antd';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { StatCard } from '@/components/dashboard/StatCard';
import { TenantDomainsPanel } from '@/features/tenants/TenantDomainsPanel';
import { useSetTenantStatus, useTenant, useUpdateTenant } from '@/features/tenants/platform-api';
import { ApiError, errorMessage } from '@/services/api/client';
import type { TenantStatus } from '@/types/api';
import { formatDate, formatDateTime, initials } from '@/utils/format';
import { useI18n } from '@/i18n';

/** Labels and help text come from the dictionary (t.admin.detail.actions). */
const STATUS_ACTIONS: Record<TenantStatus, { danger?: boolean }> = { ACTIVE: {}, SUSPENDED: { danger: true }, DEACTIVATED: { danger: true } };

export default function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t: tr } = useI18n();
  const x = tr.admin.detail;
  const { data: t, isLoading, error } = useTenant(id);
  const { message } = App.useApp();
  const setStatus = useSetTenantStatus(id);
  const update = useUpdateTenant(id);
  const [statusTarget, setStatusTarget] = useState<TenantStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [statusForm] = Form.useForm<{ reason: string }>();
  const [editForm] = Form.useForm();

  if (error) {
    return (
      <GlassCard initial="hidden" animate="show">
        <Result status={error instanceof ApiError && error.status === 404 ? '404' : 'error'} title={x.notFound} extra={<Link href="/admin/tenants"><Button>{x.back}</Button></Link>} />
      </GlassCard>
    );
  }
  if (isLoading || !t) return <Skeleton active paragraph={{ rows: 10 }} />;

  const submitStatus = async () => {
    const { reason } = await statusForm.validateFields();
    try {
      await setStatus.mutateAsync({ status: statusTarget!, reason });
      message.success(x.nowStatus(t.tenantName, tr.common.status[statusTarget!] ?? statusTarget!));
      setStatusTarget(null);
      statusForm.resetFields();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const submitEdit = async () => {
    const v = await editForm.validateFields();
    try {
      await update.mutateAsync({ tenantName: v.tenantName, contactEmail: v.contactEmail || undefined, contactPhone: v.contactPhone || undefined });
      message.success(x.saved);
      setEditing(false);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const statusMenu = (Object.keys(STATUS_ACTIONS) as TenantStatus[])
    .filter((s) => s !== t.status)
    .map((s) => ({ key: s, label: x.actions[s]!.label, danger: STATUS_ACTIONS[s].danger, onClick: () => setStatusTarget(s) }));

  return (
    <>
      <Link href="/admin/tenants" className="dim" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 18, fontSize: 13 }}>
        <ArrowLeftOutlined /> {x.all}
      </Link>
      <PageHeader
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <Avatar shape="square" size={52} style={{ borderRadius: 16, background: 'linear-gradient(135deg,#312e81,#7c5cff)', fontWeight: 800, fontSize: 20 }}>{initials(t.tenantName)}</Avatar>
            {t.tenantName}
            <StatusPill status={t.status} pulse={t.status === 'ACTIVE'} />
          </span>
        }
        subtitle={<span className="mono">{t.tenantSlug}</span>}
        actions={
          <>
            <Button icon={<EditOutlined />} onClick={() => { editForm.setFieldsValue(t); setEditing(true); }}>{x.editDetails}</Button>
            <Dropdown menu={{ items: statusMenu }} trigger={['click']}>
              <Button>{x.changeStatus} <DownOutlined /></Button>
            </Dropdown>
          </>
        }
      />

      <Stagger>
        <Row gutter={[18, 18]}>
          <Col xs={24} md={8}><StatCard label={x.activeStaff} value={t.usage.activeMembers} icon={<UserOutlined />} tone="emerald" /></Col>
          <Col xs={24} md={8}><StatCard label={x.allSeats} value={t.usage.totalMembers} icon={<TeamOutlined />} tone="cyan" /></Col>
          <Col xs={24} md={8}><StatCard label={x.domains} value={t.domains.length} icon={<GlobalOutlined />} tone="pink" hint={x.serving(t.domains.filter((d) => d.isActive).length)} /></Col>

          <Col xs={24} xl={16}>
            <TenantDomainsPanel tenantId={t.id} tenantName={t.tenantName} domains={t.domains} />
          </Col>
          <Col xs={24} xl={8}>
            <GlassCard title={x.details} style={{ height: '100%' }}>
              <Descriptions
                column={1}
                size="small"
                items={[
                  { key: 'e', label: x.contactEmail, children: t.contactEmail ?? '—' },
                  { key: 'p', label: x.contactPhone, children: t.contactPhone ?? '—' },
                  { key: 'c', label: x.onboarded, children: formatDate(t.createdAt) },
                  { key: 'u', label: x.lastUpdated, children: formatDateTime(t.updatedAt) },
                ]}
              />
              <p className="dim" style={{ fontSize: 12.5, marginBottom: 0, marginTop: 14 }}>
                {x.privacy}
              </p>
            </GlassCard>
          </Col>
        </Row>
      </Stagger>

      <Modal
        open={!!statusTarget}
        title={statusTarget && x.statusTitle(x.actions[statusTarget]!.label, t.tenantName)}
        okText={statusTarget && x.actions[statusTarget]!.label}
        okButtonProps={{ danger: statusTarget ? STATUS_ACTIONS[statusTarget].danger : false, loading: setStatus.isPending }}
        onOk={submitStatus}
        onCancel={() => setStatusTarget(null)}
        destroyOnHidden
      >
        <p className="dim">{statusTarget && x.actions[statusTarget]!.help}</p>
        <Form form={statusForm} layout="vertical">
          <Form.Item name="reason" label={x.reason} rules={[{ required: true, min: 3, max: 500 }]}>
            <Input.TextArea rows={3} autoFocus />
          </Form.Item>
        </Form>
      </Modal>

      <Modal open={editing} title={x.editTitle} okText={x.save} onOk={submitEdit} okButtonProps={{ loading: update.isPending }} onCancel={() => setEditing(false)}>
        <Form form={editForm} layout="vertical">
          <Form.Item name="tenantName" label={x.businessName} rules={[{ required: true, min: 2, max: 200 }]}><Input /></Form.Item>
          <Form.Item name="contactEmail" label={x.contactEmail} rules={[{ type: 'email' }]}><Input /></Form.Item>
          <Form.Item name="contactPhone" label={x.contactPhone} rules={[{ max: 32 }]}><Input /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
