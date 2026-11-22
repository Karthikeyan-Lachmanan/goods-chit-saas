'use client';

import { MoreOutlined, SearchOutlined, UserAddOutlined } from '@ant-design/icons';
import { App, Avatar, Button, Dropdown, Form, Input, Modal, Select, Table } from 'antd';
import { useMemo, useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { useAddStaff, useRoles, useStaff, useUpdateStaff } from '@/features/console/console-api';
import { errorMessage } from '@/services/api/client';
import { roleLabel } from '@/features/console/permission-groups';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import type { StaffMember } from '@/types/api';
import { formatDate, initials } from '@/utils/format';

const AVATAR_GRADIENTS = ['var(--violet),var(--cyan-2)', 'var(--pink),var(--pink-2)', 'var(--plan-3a),var(--plan-3b)', '#d97706,#fbbf24', 'var(--plan-4a),var(--plan-4b)'];
const gradientFor = (id: string) => `linear-gradient(135deg, ${AVATAR_GRADIENTS[parseInt(id.slice(0, 2), 16) % AVATAR_GRADIENTS.length]})`;

export default function StaffPage() {
  const { me, can } = useAuth();
  const { t } = useI18n();
  const x = t.team.staff;
  const canManage = can('staff.manage');
  const staff = useStaff();
  const roles = useRoles();
  const add = useAddStaff();
  const update = useUpdateStaff();
  const { message, modal } = App.useApp();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [form] = Form.useForm<{ name: string; email: string; password?: string; roleId: string }>();

  /** Roles the current user may hand out (backend enforces the same rule). */
  const assignable = useMemo(
    () => (roles.data ?? []).filter((r) => r.permissions.every((p) => me?.permissions.includes(p))),
    [roles.data, me],
  );
  const roleOptions = assignable.map((r) => ({ value: r.id, label: roleLabel(r.roleName, t) }));

  const rows = (staff.data ?? []).filter((m) => {
    const q = search.trim().toLowerCase();
    return !q || m.user.name.toLowerCase().includes(q) || m.user.email.toLowerCase().includes(q) || m.role.roleName.toLowerCase().includes(q);
  });

  const submit = async () => {
    const v = await form.validateFields();
    try {
      await add.mutateAsync({ ...v, password: v.password || undefined });
      message.success(x.added(v.name));
      setOpen(false);
      form.resetFields();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const changeRole = (m: StaffMember, roleId: string) =>
    update.mutate({ id: m.id, roleId }, { onSuccess: () => message.success(x.roleUpdated(m.user.name)), onError: (e) => message.error(errorMessage(e)) });

  const toggleStatus = (m: StaffMember) => {
    const suspending = m.status === 'ACTIVE';
    modal.confirm({
      title: suspending ? x.suspendTitle(m.user.name) : x.reactivateTitle(m.user.name),
      content: suspending ? x.suspendBody : x.reactivateBody,
      okText: suspending ? x.suspend : x.reactivate,
      okButtonProps: { danger: suspending },
      onOk: () =>
        update.mutateAsync({ id: m.id, status: suspending ? 'SUSPENDED' : 'ACTIVE' }).then(
          () => void message.success(suspending ? x.suspended : x.restored),
          (e) => void message.error(errorMessage(e)),
        ),
    });
  };

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={x.subtitle}
        actions={canManage && <Button type="primary" icon={<UserAddOutlined />} onClick={() => setOpen(true)}>{x.add}</Button>}
      />
      <Stagger>
        <GlassCard padding={0}>
          <div style={{ padding: 18 }}>
            <Input allowClear prefix={<SearchOutlined className="dim" />} placeholder={x.search} value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 340 }} aria-label={x.searchLabel} />
          </div>
          <Table<StaffMember>
            rowKey="id"
            loading={staff.isLoading}
            dataSource={rows}
            scroll={{ x: 720 }}
            pagination={{ pageSize: 20, hideOnSinglePage: true, style: { padding: '0 18px' } }}
            columns={[
              {
                title: x.col.member, key: 'member',
                render: (_, m) => (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <Avatar size={40} style={{ background: gradientFor(m.user.id), fontWeight: 700 }}>{initials(m.user.name)}</Avatar>
                    <div>
                      <div style={{ fontWeight: 700 }}>{m.user.name}{m.user.id === me?.user.id && <span className="dim" style={{ fontWeight: 500 }}>{x.you}</span>}</div>
                      <div className="dim" style={{ fontSize: 12.5 }}>{m.user.email}</div>
                    </div>
                  </div>
                ),
              },
              {
                title: x.col.role, key: 'role', width: 240,
                render: (_, m) =>
                  canManage && assignable.some((r) => r.id === m.role.id) ? (
                    <Select size="small" value={m.role.id} style={{ width: 200 }} options={roleOptions} onChange={(v) => changeRole(m, v)} aria-label={x.roleFor(m.user.name)} />
                  ) : (
                    <span style={{ fontWeight: 600 }}>{roleLabel(m.role.roleName, t)}</span>
                  ),
              },
              { title: x.col.status, dataIndex: 'status', width: 150, render: (s: string) => <StatusPill status={s} /> },
              { title: x.col.joined, dataIndex: 'createdAt', width: 140, render: (v: string) => <span className="dim">{formatDate(v)}</span> },
              {
                key: 'actions', width: 56,
                render: (_, m) =>
                  canManage && m.user.id !== me?.user.id ? (
                    <Dropdown trigger={['click']} menu={{ items: [{ key: 's', label: m.status === 'ACTIVE' ? x.suspendAccess : x.reactivate, danger: m.status === 'ACTIVE', onClick: () => toggleStatus(m) }] }}>
                      <Button type="text" icon={<MoreOutlined />} aria-label={x.actionsFor(m.user.name)} />
                    </Dropdown>
                  ) : null,
              },
            ]}
          />
        </GlassCard>
      </Stagger>

      <Modal open={open} title={x.modalTitle} okText={x.modalOk} onOk={submit} okButtonProps={{ loading: add.isPending }} onCancel={() => setOpen(false)} destroyOnHidden>
        <Form form={form} layout="vertical" requiredMark="optional">
          <Form.Item name="name" label={x.name} rules={[{ required: true, max: 200 }]}><Input autoFocus /></Form.Item>
          <Form.Item name="email" label={x.email} rules={[{ required: true, type: 'email' }]}><Input /></Form.Item>
          <Form.Item name="roleId" label={x.role} rules={[{ required: true, message: x.chooseRole }]} extra={x.roleHint}>
            <Select options={roleOptions} placeholder={x.selectRole} />
          </Form.Item>
          <Form.Item name="password" label={x.password} rules={[{ min: 10, message: x.passwordMin }, { max: 200 }]} extra={x.passwordHint}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
