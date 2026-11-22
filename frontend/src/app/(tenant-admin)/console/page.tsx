'use client';

import {
  BarChartOutlined, CarOutlined, CheckCircleFilled, GiftOutlined, GlobalOutlined, MailOutlined,
  RightOutlined, SafetyOutlined, TeamOutlined, UserOutlined, WalletOutlined,
} from '@ant-design/icons';
import { Col, Progress, Row, Typography } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/dashboard/StatCard';
import { useCustomerStats, useDomains, useRoles, useSettings, useStaff } from '@/features/console/console-api';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';

const UPCOMING = [
  { icon: <WalletOutlined />, key: 'collections', tone: 'var(--pink-2)' },
  { icon: <CarOutlined />, key: 'fulfilment', tone: '#34d399' },
  { icon: <BarChartOutlined />, key: 'reports', tone: '#fbbf24' },
] as const;

interface Task {
  key: string;
  label: string;
  done: boolean;
  /** Omitted for steps the business can't do itself (e.g. domains, managed by the platform). */
  href?: string;
  hint: string;
}

const ROW_STYLE = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, color: 'inherit', textDecoration: 'none', background: 'var(--surface-1)', border: '1px solid var(--surface-2)' } as const;

function Checklist({ tasks }: { tasks: Task[] }) {
  const { t: tr } = useI18n();
  const done = tasks.filter((t) => t.done).length;
  const pct = Math.round((done / tasks.length) * 100);
  return (
    <GlassCard title={tr.dashboard.setup} extra={<span className="dim" style={{ fontSize: 13 }}>{tr.dashboard.doneOf(done, tasks.length)}</span>} style={{ height: '100%' }}>
      <div style={{ display: 'flex', gap: 26, alignItems: 'center', flexWrap: 'wrap' }}>
        <Progress
          type="circle"
          percent={pct}
          size={116}
          strokeWidth={8}
          strokeColor={{ '0%': 'var(--violet)', '100%': 'var(--cyan-2)' }}
          railColor="var(--line)"
          format={(p) => <span style={{ fontWeight: 800, fontSize: 24 }}>{p}%</span>}
        />
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, flex: 1, minWidth: 240, display: 'grid', gap: 8 }}>
          {tasks.map((t, i) => {
            const body = (
              <>
                {t.done ? (
                  <CheckCircleFilled style={{ color: 'var(--c-green)', fontSize: 18 }} aria-label={tr.dashboard.done} />
                ) : (
                  <span aria-label={tr.dashboard.todo} style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid var(--line-strong)', display: 'inline-block' }} />
                )}
                <span style={{ flex: 1 }}>
                  <span style={{ display: 'block', fontWeight: 600, textDecoration: t.done ? 'line-through' : undefined, opacity: t.done ? 0.6 : 1 }}>{t.label}</span>
                  {!t.done && <span className="dim" style={{ fontSize: 12.5 }}>{t.hint}</span>}
                </span>
                {t.href && <RightOutlined className="dim" style={{ fontSize: 11 }} />}
              </>
            );
            return (
              <motion.li key={t.key} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.06 }}>
                {t.href ? <Link href={t.href} style={ROW_STYLE}>{body}</Link> : <div style={ROW_STYLE}>{body}</div>}
              </motion.li>
            );
          })}
        </ul>
      </div>
    </GlassCard>
  );
}

function SettingTile({ icon, label, on, href }: { icon: ReactNode; label: string; on: boolean | undefined; href: string }) {
  const { t } = useI18n();
  return (
    <Link href={href} style={{ color: 'inherit', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, background: 'var(--surface-1)', border: '1px solid var(--surface-2)' }}>
      <span style={{ fontSize: 17, color: 'var(--c-violet)', display: 'inline-flex' }}>{icon}</span>
      <span style={{ flex: 1, fontWeight: 600 }}>{label}</span>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: on ? 'var(--c-green)' : 'var(--text-dim)' }}>{on === undefined ? '—' : on ? t.dashboard.on : t.dashboard.off}</span>
    </Link>
  );
}

export default function ConsoleOverview() {
  const { me, can } = useAuth();
  const { t } = useI18n();
  const d = t.dashboard;
  const canStaff = can('staff.view');
  const canSettings = can('tenant.settings.view');
  const staff = useStaff(canStaff);
  const roles = useRoles(canStaff);
  const domains = useDomains(canSettings);
  const settings = useSettings(canSettings);
  const canCustomers = can('customer.view');
  const customerStats = useCustomerStats(canCustomers);

  const activeStaff = staff.data?.filter((m) => m.status === 'ACTIVE').length;
  const liveDomains = domains.data?.filter((d) => d.isActive).length;
  const customLive = domains.data?.some((d) => d.domainType === 'CUSTOM_DOMAIN' && d.isActive) ?? false;
  const primary = domains.data?.find((d) => d.isPrimary);
  const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';

  const tasks: Task[] = [
    { key: 'brand', label: d.tasks.brand, done: !!settings.data?.branding.primaryColor, href: '/console/settings', hint: d.tasks.brandHint },
    { key: 'staff', label: d.tasks.staff, done: (staff.data?.length ?? 0) > 1, href: '/console/staff', hint: d.tasks.staffHint },
    { key: 'domain', label: d.tasks.domain, done: customLive, hint: d.tasks.domainHint },
    { key: 'support', label: d.tasks.support, done: !!settings.data?.branding.supportEmail || !!settings.data?.branding.supportPhone, href: '/console/settings', hint: d.tasks.supportHint },
  ];

  return (
    <>
      <PageHeader
        eyebrow={me?.role?.roleName}
        title={<>{d.welcome}<span className="text-gradient">{me?.user.name.split(' ')[0]}</span></>}
        subtitle={<>{d.workingIn}<strong style={{ color: 'var(--text-strong)' }}>{me?.tenant?.tenantName}</strong></>}
      />
      <Stagger>
        <Row gutter={[18, 18]}>
          {canStaff && <Col xs={24} sm={12} xl={6}><StatCard label={d.activeStaff} value={activeStaff} icon={<TeamOutlined />} tone="violet" loading={staff.isLoading} hint={staff.data && d.seats(staff.data.length)} /></Col>}
          {canStaff && <Col xs={24} sm={12} xl={6}><StatCard label={d.roles} value={roles.data?.length} icon={<SafetyOutlined />} tone="cyan" loading={roles.isLoading} hint={roles.data && d.custom(roles.data.filter((r) => !r.isSystem).length)} /></Col>}
          {canSettings && <Col xs={24} sm={12} xl={6}><StatCard label={d.liveDomains} value={liveDomains} icon={<GlobalOutlined />} tone="pink" loading={domains.isLoading} hint={domains.data && d.configured(domains.data.length)} /></Col>}
          {canCustomers ? (
            <Col xs={24} sm={12} xl={6}>
              <Link href="/console/customers" style={{ color: 'inherit', textDecoration: 'none', display: 'block', height: '100%' }}>
                <StatCard
                  label={d.customers}
                  value={customerStats.data?.total}
                  icon={<UserOutlined />}
                  tone="amber"
                  loading={customerStats.isLoading}
                  hint={customerStats.data && (customerStats.data.byStatus.PENDING_APPROVAL ? d.awaitingApproval(customerStats.data.byStatus.PENDING_APPROVAL) : d.noApprovals)}
                />
              </Link>
            </Col>
          ) : (
            <Col xs={24} sm={12} xl={6}><StatCard label={d.yourPermissions} value={me?.permissions.length} icon={<SafetyOutlined />} tone="amber" hint={me?.role?.roleName} /></Col>
          )}

          {canSettings && canStaff && <Col xs={24} xl={14}><Checklist tasks={tasks} /></Col>}
          {canSettings && (
            <Col xs={24} xl={canStaff ? 10 : 24}>
              <GlassCard title={d.registration} style={{ height: '100%' }}>
                {primary && (
                  <div style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 14, background: 'rgb(var(--violet-rgb) / 0.08)', border: '1px solid rgb(var(--violet-rgb) / 0.22)' }}>
                    <div className="dim" style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{d.portal}</div>
                    <Typography.Link className="mono" href={`${window.location.protocol}//${primary.domain}${port}`} target="_blank" copyable={{ text: `${window.location.protocol}//${primary.domain}${port}` }} style={{ fontWeight: 700 }}>
                      {primary.domain}
                    </Typography.Link>
                  </div>
                )}
                <div style={{ display: 'grid', gap: 10 }}>
                  <SettingTile icon={<MailOutlined />} label={d.emailVerification} on={settings.data?.requireEmailVerification} href="/console/settings" />
                  <SettingTile icon={<SafetyOutlined />} label={d.manualApproval} on={settings.data?.requireCustomerApproval} href="/console/settings" />
                  <SettingTile icon={<UserOutlined />} label={d.openRegistration} on={settings.data?.allowCustomerRegistration} href="/console/settings" />
                </div>
              </GlassCard>
            </Col>
          )}

          <Col xs={24}>
            <GlassCard title={d.coming} extra={<span className="eyebrow" style={{ padding: '4px 10px', fontSize: 10.5 }}>{d.nextReleases}</span>}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                {UPCOMING.map((m, i) => (
                  <motion.div
                    key={m.key}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 + i * 0.05 }}
                    style={{ padding: 16, borderRadius: 16, background: 'var(--surface-1)', border: '1px dashed var(--line-strong)', display: 'flex', alignItems: 'center', gap: 12 }}
                  >
                    <span style={{ color: m.tone, fontSize: 18, display: 'inline-flex' }}>{m.icon}</span>
                    <span style={{ fontWeight: 600 }}>{d.upcoming[m.key]}</span>
                  </motion.div>
                ))}
              </div>
            </GlassCard>
          </Col>
        </Row>
      </Stagger>
    </>
  );
}
