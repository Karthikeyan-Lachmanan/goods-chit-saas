'use client';

import { AppstoreOutlined, EditOutlined, FileProtectOutlined, GiftOutlined, PauseCircleOutlined, PlusOutlined, SearchOutlined, TeamOutlined, UnorderedListOutlined, WalletOutlined } from '@ant-design/icons';
import { Button, Col, Empty, Input, Row, Segmented, Skeleton, Table, Tag } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { StatCard } from '@/components/dashboard/StatCard';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { MasterTermsModal } from '@/features/plans/MasterTermsModal';
import { MemberStats, PlanActionsMenu, type ManagedPlan } from '@/features/plans/PlanActions';
import { PlanHeadline } from '@/features/plans/PlanPresentation';
import { usePlans } from '@/features/plans/plans-api';
import { NewSubscriptionModal } from '@/features/subscriptions/NewSubscriptionModal';
import { SignupLinkButton } from '@/features/customers/SignupLink';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import type { PlanListItem, PlanStatus } from '@/types/api';
import { fromNow } from '@/utils/format';
import { durationText, formatMoney } from '@/utils/money';

type Filter = 'ALL' | PlanStatus;
type View = 'table' | 'cards';
const VIEW_KEY = 'plans.view';

const managed = (p: PlanListItem): ManagedPlan => ({
  id: p.id, planName: p.planName, status: p.status, hasPublished: !!p.published, canDelete: p.canDelete, subscriptions: p.subscriptions,
});

/** Final value at maturity when the plan has a bonus, else what the customer pays. */
const finalValue = (p: PlanListItem) => p.published?.maturityValue ?? p.published?.totalValue ?? null;

export default function PlansPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const x = t.plans;
  const router = useRouter();
  const canManage = can('plan.update');
  const [status, setStatus] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('table');
  const [addTo, setAddTo] = useState<string | null>(null);
  const [masterOpen, setMasterOpen] = useState(false);
  const addMembers = can('subscription.create') ? (p: ManagedPlan) => setAddTo(p.id) : undefined;
  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === 'cards' || v === 'table') setView(v);
    } catch { /* storage unavailable */ }
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage unavailable */ }
  };

  const q = search.trim() || undefined;
  // Everything except archived (feeds the stats and the non-archived tabs), plus archived on demand.
  const live = usePlans({ search: q });
  const archived = usePlans({ status: 'ARCHIVED', search: q }, status === 'ARCHIVED');
  const all = live.data ?? [];
  const rows = useMemo(
    () => (status === 'ARCHIVED' ? (archived.data ?? []) : status === 'ALL' ? all : all.filter((p) => p.status === status)),
    [status, all, archived.data],
  );
  const loading = status === 'ARCHIVED' ? archived.isLoading : live.isLoading;

  const stats = useMemo(() => {
    const count = (s: PlanStatus) => all.filter((p) => p.status === s).length;
    return {
      plans: all.length,
      open: count('ACTIVE'),
      paused: count('PAUSED'),
      drafts: count('DRAFT'),
      members: all.reduce((n, p) => n + p.subscriptions.total, 0),
      active: all.reduce((n, p) => n + p.subscriptions.active, 0),
      pending: all.reduce((n, p) => n + p.subscriptions.pending, 0),
      unused: all.filter((p) => p.subscriptions.total === 0).length,
    };
  }, [all]);

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={x.subtitle}
        actions={
          <>
            <SignupLinkButton label={x.signupLink} />
            <Button icon={<FileProtectOutlined />} onClick={() => setMasterOpen(true)}>{t.builder.masterButton}</Button>
            {can('plan.create') && <Link href="/console/plans/new"><Button type="primary" icon={<PlusOutlined />}>{x.create}</Button></Link>}
          </>
        }
      />
      <MasterTermsModal open={masterOpen} onClose={() => setMasterOpen(false)} />

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={12} xl={6}><StatCard label={x.stats.plans} value={stats.plans} icon={<GiftOutlined />} tone="violet" loading={live.isLoading} hint={x.stats.plansHint(stats.open, stats.drafts)} /></Col>
        <Col xs={12} xl={6}><StatCard label={x.stats.members} value={stats.members} icon={<TeamOutlined />} tone="cyan" loading={live.isLoading} hint={x.stats.membersHint(stats.active)} /></Col>
        <Col xs={12} xl={6}><StatCard label={x.stats.pending} value={stats.pending} icon={<WalletOutlined />} tone="amber" loading={live.isLoading} hint={x.stats.pendingHint} /></Col>
        <Col xs={12} xl={6}><StatCard label={x.stats.paused} value={stats.paused} icon={<PauseCircleOutlined />} tone="pink" loading={live.isLoading} hint={x.stats.pausedHint(stats.unused)} /></Col>
      </Row>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18 }}>
        <Input allowClear prefix={<SearchOutlined className="dim" />} placeholder={x.search} value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320 }} aria-label={x.search} />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Segmented<Filter>
            value={status}
            onChange={setStatus}
            options={[
              { label: `${x.tabs.ALL} (${stats.plans})`, value: 'ALL' },
              { label: `${x.tabs.ACTIVE} (${stats.open})`, value: 'ACTIVE' },
              { label: `${x.tabs.PAUSED} (${stats.paused})`, value: 'PAUSED' },
              { label: `${x.tabs.DRAFT} (${stats.drafts})`, value: 'DRAFT' },
              { label: x.tabs.ARCHIVED, value: 'ARCHIVED' },
            ]}
          />
          <Segmented<View>
            value={view}
            onChange={changeView}
            options={[{ value: 'table', icon: <UnorderedListOutlined />, title: x.table }, { value: 'cards', icon: <AppstoreOutlined />, title: x.cards }]}
            aria-label={x.layout}
          />
        </div>
      </div>

      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : !rows.length ? (
        <GlassCard initial="hidden" animate="show" padding={48}>
          <Empty
            image={<GiftOutlined style={{ fontSize: 54, color: 'var(--c-violet)' }} />}
            description={search || status !== 'ALL' ? x.noMatch : x.empty}
          >
            {can('plan.create') && !search && status === 'ALL' && <Link href="/console/plans/new"><Button type="primary" icon={<PlusOutlined />}>{x.create}</Button></Link>}
          </Empty>
        </GlassCard>
      ) : view === 'table' ? (
        <GlassCard initial="hidden" animate="show" padding={0} style={{ overflow: 'hidden' }}>
          <Table<PlanListItem>
            rowKey="id"
            dataSource={rows}
            scroll={{ x: 980 }}
            pagination={rows.length > 20 ? { pageSize: 20, showTotal: (n) => x.count(n), style: { padding: '0 18px' } } : false}
            onRow={(r) => ({ onClick: () => router.push(`/console/plans/${r.id}`), style: { cursor: 'pointer' } })}
            columns={[
              {
                title: x.col.plan, key: 'plan',
                render: (_, p) => (
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{p.planName}</div>
                    <div className="dim" style={{ fontSize: 12 }}>
                      {p.category ?? x.uncategorised} · {x.updated(fromNow(p.updatedAt))}
                      {p.draftVersion && <Tag color="purple" icon={<EditOutlined />} style={{ marginLeft: 8, fontSize: 11 }}>{x.draftV(p.draftVersion.versionNumber)}</Tag>}
                    </div>
                  </div>
                ),
              },
              { title: x.col.status, key: 'status', width: 140, render: (_, p) => <StatusPill status={p.status} label={p.status === 'ACTIVE' ? x.open : undefined} pulse={p.status === 'ACTIVE'} /> },
              {
                title: x.col.emi, key: 'emi', width: 170,
                render: (_, p) => p.published ? (
                  <span><strong>{formatMoney(p.published.defaultInstallmentAmount)}</strong> <span className="dim">× {p.published.installmentCount}</span></span>
                ) : <span className="dim">{x.notPublished}</span>,
              },
              {
                title: x.col.value, key: 'value', width: 160,
                sorter: (a, b) => Number(finalValue(a) ?? 0) - Number(finalValue(b) ?? 0),
                render: (_, p) => finalValue(p) ? (
                  <span>
                    <strong style={{ color: p.published?.maturityValue ? 'var(--c-green)' : undefined }}>{formatMoney(finalValue(p))}</strong>
                    {p.published?.bonusAmount && Number(p.published.bonusAmount) > 0 && <div className="dim" style={{ fontSize: 11.5 }}>{x.inclBonus(formatMoney(p.published.bonusAmount))}</div>}
                  </span>
                ) : '—',
              },
              {
                title: x.col.members, key: 'members', width: 320,
                sorter: (a, b) => a.subscriptions.total - b.subscriptions.total,
                defaultSortOrder: undefined,
                render: (_, p) => <MemberStats stats={p.subscriptions} compact />,
              },
              ...(canManage ? [{ title: '', key: 'actions', width: 56, fixed: 'right' as const, render: (_: unknown, p: PlanListItem) => <PlanActionsMenu plan={managed(p)} onAddMembers={addMembers} /> }] : []),
            ]}
          />
        </GlassCard>
      ) : (
        <Stagger style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 18 }}>
          {rows.map((p) => (
            <Link key={p.id} href={`/console/plans/${p.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <GlassCard interactive padding={22} style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.01em' }}>{p.planName}</div>
                    <div className="dim" style={{ fontSize: 12.5, marginTop: 2 }}>{p.category ?? x.uncategorised} · {x.updated(fromNow(p.updatedAt))}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <StatusPill status={p.status} label={p.status === 'ACTIVE' ? x.open : undefined} pulse={p.status === 'ACTIVE'} />
                    {canManage && <PlanActionsMenu plan={managed(p)} onAddMembers={addMembers} />}
                  </div>
                </div>
                {p.published ? (
                  <div>
                    <PlanHeadline
                      installment={p.published.defaultInstallmentAmount}
                      count={p.published.installmentCount}
                      frequency={p.published.installmentFrequency}
                      duration={durationText(p.published.durationValue, p.published.durationUnit)}
                      total={p.published.totalValue}
                    />
                    {p.published.maturityValue && (
                      <div style={{ fontSize: 13, marginTop: 6 }}>
                        {x.chitValue} <strong style={{ color: 'var(--c-green)' }}>{formatMoney(p.published.maturityValue)}</strong>
                        {p.published.bonusAmount && <span className="dim">{x.bonusSuffix(formatMoney(p.published.bonusAmount))}</span>}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="dim" style={{ fontSize: 13.5 }}>{x.notPublishedYet}</div>
                )}
                <div style={{ marginTop: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <MemberStats stats={p.subscriptions} />
                  {p.published && <Tag style={{ marginInlineEnd: 0 }}>v{p.published.versionNumber}</Tag>}
                  {p.draftVersion && <Tag color="purple" icon={<EditOutlined />} style={{ marginInlineEnd: 0 }}>{x.draftV(p.draftVersion.versionNumber)}</Tag>}
                </div>
              </GlassCard>
            </Link>
          ))}
        </Stagger>
      )}
      <NewSubscriptionModal open={!!addTo} planId={addTo} onClose={() => setAddTo(null)} />
    </>
  );
}
