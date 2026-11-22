'use client';

import { CrownFilled, LockOutlined, PlusOutlined, SafetyOutlined, TeamOutlined } from '@ant-design/icons';
import { App, Alert, Button, Checkbox, Col, Drawer, Form, Input, Row, Skeleton, Tag, Tooltip } from 'antd';
import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { useCreateRole, usePermissions, useRoles, useSetRolePermissions } from '@/features/console/console-api';
import { groupLabel, groupOf, groupPermissions, permissionLabel, PERMISSION_GROUPS, roleDescription, roleLabel } from '@/features/console/permission-groups';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { Permission, Role } from '@/types/api';
import { alpha } from '@/utils/color';

const ADMIN_ROLE = 'Tenant Admin';

/** Grouped permission checklist. Permissions the editor does not hold are locked (no escalation). */
function PermissionMatrix({ all, value, onChange, held, readOnly }: { all: Permission[]; value: string[]; onChange: (v: string[]) => void; held: Set<string>; readOnly: boolean }) {
  const { t } = useI18n();
  const groups = useMemo(() => groupPermissions(all), [all]);
  const set = new Set(value);
  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(set);
    for (const k of keys) if (held.has(k)) (on ? next.add(k) : next.delete(k));
    onChange([...next]);
  };
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {groups.map((g) => {
        const editable = g.items.filter((p) => held.has(p.key)).map((p) => p.key);
        const checked = g.items.filter((p) => set.has(p.key)).length;
        return (
          <div key={g.key} style={{ borderRadius: 16, border: '1px solid var(--line)', background: 'var(--surface-1)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'var(--surface-1)' }}>
              <span style={{ color: g.meta.tone, fontSize: 16, display: 'inline-flex' }}>{g.meta.icon}</span>
              <span style={{ fontWeight: 700, flex: 1 }}>{groupLabel(g.key, g.meta.label, t)}</span>
              <span className="dim" style={{ fontSize: 12 }}>{checked}/{g.items.length}</span>
              {!readOnly && editable.length > 0 && (
                <Checkbox
                  checked={editable.every((k) => set.has(k))}
                  indeterminate={editable.some((k) => set.has(k)) && !editable.every((k) => set.has(k))}
                  onChange={(e) => toggle(editable, e.target.checked)}
                  aria-label={t.team.roles.toggleAll(groupLabel(g.key, g.meta.label, t))}
                />
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 4, padding: '10px 12px' }}>
              {g.items.map((p) => {
                const locked = !held.has(p.key);
                const box = (
                  <Checkbox key={p.key} checked={set.has(p.key)} disabled={readOnly || locked} onChange={(e) => toggle([p.key], e.target.checked)} style={{ padding: '6px 4px' }}>
                    <span style={{ fontSize: 13.5 }}>{permissionLabel(p.key, p.description, t)}</span>
                    {locked && !readOnly && <LockOutlined className="dim" style={{ marginLeft: 6, fontSize: 11 }} />}
                  </Checkbox>
                );
                return locked && !readOnly ? <Tooltip key={p.key} title={t.team.roles.onlyHeld}>{box}</Tooltip> : box;
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RoleCard({ role, onOpen }: { role: Role; onOpen: () => void }) {
  const { t } = useI18n();
  const r = t.team.roles;
  const groups = [...new Set(role.permissions.map(groupOf))];
  const isAdmin = role.isSystem && role.roleName === ADMIN_ROLE;
  return (
    <GlassCard interactive padding={22} onClick={onOpen} style={{ cursor: 'pointer', height: '100%' }} role="button" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <span className="icon-orb" style={{ width: 40, height: 40, fontSize: 17, background: isAdmin ? 'linear-gradient(135deg,#d97706,#fbbf24)' : 'linear-gradient(135deg, var(--violet-deep), var(--violet))', color: isAdmin ? 'var(--c-amber)' : 'var(--violet)' }}>
          <span style={{ color: '#fff', display: 'inline-flex' }}>{isAdmin ? <CrownFilled /> : <SafetyOutlined />}</span>
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15.5 }}>{roleLabel(role.roleName, t)}</div>
          <div className="dim" style={{ fontSize: 12.5 }}>{role.isSystem ? r.builtIn : r.custom} · {r.permissionsCount(role.permissions.length)}</div>
        </div>
      </div>
      <div className="dim" style={{ fontSize: 13.5, minHeight: 40, lineHeight: 1.5 }}>{roleDescription(role.roleName, role.description, t) ?? r.noDescription}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
        {groups.slice(0, 5).map((g) => (
          <Tag key={g} style={{ borderColor: `${alpha(PERMISSION_GROUPS[g]?.tone ?? '#94a3b8', 0.33)}`, color: PERMISSION_GROUPS[g]?.tone }}>{groupLabel(g, PERMISSION_GROUPS[g]?.label ?? g, t)}</Tag>
        ))}
        {groups.length > 5 && <Tag>+{groups.length - 5}</Tag>}
      </div>
      <div className="dim" style={{ fontSize: 12.5, marginTop: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <TeamOutlined /> {r.members(role.memberCount)}
      </div>
    </GlassCard>
  );
}

export default function RolesPage() {
  const { me, can } = useAuth();
  const { t } = useI18n();
  const x = t.team.roles;
  const canManage = can('staff.manage');
  const roles = useRoles();
  const perms = usePermissions();
  const setPerms = useSetRolePermissions();
  const create = useCreateRole();
  const { message } = App.useApp();
  const held = useMemo(() => new Set(me?.permissions ?? []), [me]);

  const [editing, setEditing] = useState<Role | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [form] = Form.useForm<{ roleName: string; description?: string }>();

  const openRole = (r: Role) => {
    setEditing(r);
    setDraft(r.permissions);
  };
  const openCreate = () => {
    form.resetFields();
    setDraft([]);
    setCreating(true);
  };

  const isAdminRole = editing?.isSystem && editing.roleName === ADMIN_ROLE;
  const readOnly = !canManage || !!isAdminRole;
  const changed = editing && [...draft].sort().join() !== [...editing.permissions].sort().join();

  const saveRole = () =>
    setPerms.mutate(
      { id: editing!.id, permissions: draft },
      { onSuccess: () => { message.success(x.updated(roleLabel(editing!.roleName, t))); setEditing(null); }, onError: (e) => message.error(errorMessage(e)) },
    );

  const saveNew = async () => {
    const v = await form.validateFields();
    try {
      await create.mutateAsync({ roleName: v.roleName.trim(), description: v.description?.trim() || undefined, permissions: draft });
      message.success(x.created(v.roleName));
      setCreating(false);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={x.subtitle}
        actions={canManage && <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{x.create}</Button>}
      />
      {roles.isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <Stagger>
          <Row gutter={[18, 18]}>
            {roles.data?.map((r) => (
              <Col key={r.id} xs={24} md={12} xl={8}><RoleCard role={r} onOpen={() => openRole(r)} /></Col>
            ))}
          </Row>
        </Stagger>
      )}

      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        size={720}
        title={editing && <span>{roleLabel(editing.roleName, t)} {editing.isSystem && <Tag style={{ marginLeft: 8 }}>{x.builtIn}</Tag>}</span>}
        extra={!readOnly && <Button type="primary" disabled={!changed} loading={setPerms.isPending} onClick={saveRole}>{x.save}</Button>}
      >
        {isAdminRole && <Alert type="info" showIcon title={x.adminAlert} style={{ marginBottom: 16 }} />}
        {!canManage && <Alert type="info" showIcon title={x.viewOnly} style={{ marginBottom: 16 }} />}
        {editing && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            {perms.data ? <PermissionMatrix all={perms.data} value={draft} onChange={setDraft} held={held} readOnly={readOnly} /> : <Skeleton active />}
          </motion.div>
        )}
      </Drawer>

      <Drawer
        open={creating}
        onClose={() => setCreating(false)}
        size={720}
        title={x.createTitle}
        extra={<Button type="primary" loading={create.isPending} onClick={saveNew}>{x.create}</Button>}
      >
        <Form form={form} layout="vertical">
          <Row gutter={14}>
            <Col xs={24} md={10}><Form.Item name="roleName" label={x.roleName} rules={[{ required: true, min: 2, max: 100 }]}><Input placeholder={x.roleNamePlaceholder} autoFocus /></Form.Item></Col>
            <Col xs={24} md={14}><Form.Item name="description" label={x.description} rules={[{ max: 300 }]}><Input placeholder={x.descriptionPlaceholder} /></Form.Item></Col>
          </Row>
        </Form>
        {perms.data ? <PermissionMatrix all={perms.data} value={draft} onChange={setDraft} held={held} readOnly={false} /> : <Skeleton active />}
      </Drawer>
    </>
  );
}
