'use client';

import { DeleteOutlined, EllipsisOutlined, UserAddOutlined, InboxOutlined, PauseCircleOutlined, PlayCircleOutlined, RollbackOutlined, TeamOutlined } from '@ant-design/icons';
import { App, Button, Dropdown, Tag, Tooltip } from 'antd';
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import { errorMessage } from '@/services/api/client';
import type { PlanStatus, PlanSubscriptionStats } from '@/types/api';
import { useI18n } from '@/i18n';
import { useChangePlanStatus, useDeletePlan } from './plans-api';

export interface ManagedPlan {
  id: string;
  planName: string;
  status: PlanStatus;
  hasPublished: boolean;
  canDelete: boolean;
  subscriptions: PlanSubscriptionStats;
}

/**
 * Pause / open / archive / restore / delete for one plan. Delete is offered only
 * while nobody has joined; otherwise the menu explains why and points to archive.
 */
export function usePlanActions(onDeleted?: () => void, onAddMembers?: (p: ManagedPlan) => void) {
  const { message, modal } = App.useApp();
  const { t } = useI18n();
  const a = t.planActions;
  const change = useChangePlanStatus();
  const del = useDeletePlan();

  const setStatus = (p: ManagedPlan, status: Exclude<PlanStatus, 'DRAFT'>, done: string) =>
    change.mutateAsync({ id: p.id, status }).then(() => message.success(done), (e) => message.error(errorMessage(e)));

  const items = (p: ManagedPlan): MenuProps['items'] => {
    const out: NonNullable<MenuProps['items']> = [];
    if (onAddMembers && p.status === 'ACTIVE' && p.hasPublished) {
      out.push({ key: 'members', icon: <UserAddOutlined />, label: a.addMembers, onClick: () => onAddMembers(p) }, { type: 'divider' });
    }
    if (p.status === 'ACTIVE') {
      out.push({
        key: 'pause', icon: <PauseCircleOutlined />, label: a.pause,
        onClick: () => modal.confirm({
          title: a.pauseTitle(p.planName),
          content: a.pauseBody,
          okText: a.pauseOk, onOk: () => setStatus(p, 'PAUSED', a.paused),
        }),
      });
    } else if (p.status === 'PAUSED' && p.hasPublished) {
      out.push({ key: 'open', icon: <PlayCircleOutlined />, label: a.resume, onClick: () => setStatus(p, 'ACTIVE', a.resumed) });
    }
    if (p.status === 'ARCHIVED') {
      out.push({ key: 'restore', icon: <RollbackOutlined />, label: a.restore, onClick: () => setStatus(p, 'PAUSED', a.restored) });
    } else {
      out.push({
        key: 'archive', icon: <InboxOutlined />, label: a.archive,
        onClick: () => modal.confirm({
          title: a.archiveTitle(p.planName),
          content: a.archiveBody,
          okText: a.archive, onOk: () => setStatus(p, 'ARCHIVED', a.archived),
        }),
      });
    }
    out.push({ type: 'divider' });
    out.push(
      p.canDelete
        ? {
            key: 'delete', danger: true, icon: <DeleteOutlined />, label: a.delete,
            onClick: () => modal.confirm({
              title: a.deleteTitle(p.planName),
              content: a.deleteBody,
              okText: t.common.actions.delete, okButtonProps: { danger: true },
              onOk: () => del.mutateAsync(p.id).then(() => { message.success(a.deleted); onDeleted?.(); }, (e) => message.error(errorMessage(e))),
            }),
          }
        : {
            key: 'delete', disabled: true, icon: <DeleteOutlined />,
            label: <Tooltip title={a.cannotDeleteHint} placement="left">{a.cannotDelete(p.subscriptions.total)}</Tooltip>,
          },
    );
    return out;
  };

  return { items, busy: change.isPending || del.isPending };
}

/** "⋯" button with the plan's actions; safe to place inside a clickable card or row. */
export function PlanActionsMenu({ plan, onDeleted, onAddMembers, children }: { plan: ManagedPlan; onDeleted?: () => void; onAddMembers?: (p: ManagedPlan) => void; children?: ReactNode }) {
  const { items, busy } = usePlanActions(onDeleted, onAddMembers);
  const { t } = useI18n();
  return (
    <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} style={{ display: 'inline-flex' }}>
      <Dropdown trigger={['click']} menu={{ items: items(plan) }} placement="bottomRight">
        {children ?? <Button type="text" icon={<EllipsisOutlined />} loading={busy} aria-label={t.planActions.actionsFor(plan.planName)} />}
      </Dropdown>
    </span>
  );
}

const CLOSED: (keyof PlanSubscriptionStats['byStatus'])[] = ['CANCELLED', 'REJECTED', 'SUSPENDED', 'DEFAULTED'];

/** Member counts for one plan: total, active, awaiting approval, completed, closed. */
export function MemberStats({ stats, compact }: { stats: PlanSubscriptionStats; compact?: boolean }) {
  const { t } = useI18n();
  const a = t.planActions;
  const s = stats.byStatus ?? {};
  const completed = s.COMPLETED ?? 0;
  const closed = CLOSED.reduce((n, k) => n + (s[k] ?? 0), 0);
  if (!stats.total) return <Tag icon={<TeamOutlined />} style={{ marginInlineEnd: 0 }}>{a.noMembers}</Tag>;
  return (
    <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <Tag icon={<TeamOutlined />} color="purple" style={{ marginInlineEnd: 0, fontWeight: 600 }}>{t.common.units.members(stats.total)}</Tag>
      {stats.active > 0 && <Tag color="green" style={{ marginInlineEnd: 0 }}>{a.active(stats.active)}</Tag>}
      {stats.pending > 0 && <Tag color="gold" style={{ marginInlineEnd: 0 }}>{compact ? a.pending(stats.pending) : a.awaiting(stats.pending)}</Tag>}
      {completed > 0 && <Tag color="blue" style={{ marginInlineEnd: 0 }}>{a.completed(completed)}</Tag>}
      {closed > 0 && <Tag style={{ marginInlineEnd: 0 }}>{a.closed(closed)}</Tag>}
    </span>
  );
}
