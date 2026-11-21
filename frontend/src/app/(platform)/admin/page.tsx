'use client';

import { CrownOutlined, GlobalOutlined, PlusOutlined, ShopOutlined, TeamOutlined } from '@ant-design/icons';
import { Avatar, Button, Col, Empty, Row, Skeleton } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { StatCard } from '@/components/dashboard/StatCard';
import { StatusBreakdown, TENANT_STATUS_SEGMENTS } from '@/components/dashboard/StatusBreakdown';
import { CreateTenantModal } from '@/features/tenants/CreateTenantModal';
import { usePlatformDashboard, useTenants } from '@/features/tenants/platform-api';
import { useAuth } from '@/services/auth/AuthProvider';
import { fromNow, initials } from '@/utils/format';
import { useI18n } from '@/i18n';

function greeting(g: { morning: string; afternoon: string; evening: string }) {
  const h = new Date().getHours();
  return h < 12 ? g.morning : h < 17 ? g.afternoon : g.evening;
}

export default function PlatformOverview() {
  const { me } = useAuth();
  const { t } = useI18n();
  const x = t.admin;
  const [creating, setCreating] = useState(false);
  const dash = usePlatformDashboard();
  const recent = useTenants({ page: 1, pageSize: 6 });
  const d = dash.data;

  return (
    <>
      <PageHeader
        eyebrow={<><CrownOutlined /> {x.superAdmin}</>}
        title={<>{greeting(x.greeting)}, <span className="text-gradient">{me?.user.name.split(' ')[0]}</span></>}
        subtitle={x.overviewSubtitle}
        actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>{x.onboard}</Button>}
      />

      <Stagger>
        <Row gutter={[18, 18]}>
          <Col xs={24} sm={12} xl={6}><StatCard label={x.stats.businesses} value={d?.tenants.total} icon={<ShopOutlined />} tone="violet" loading={dash.isLoading} hint={d && x.stats.active(d.tenants.ACTIVE)} /></Col>
          <Col xs={24} sm={12} xl={6}><StatCard label={x.stats.seats} value={d?.activeTenantMembers} icon={<TeamOutlined />} tone="cyan" loading={dash.isLoading} hint={x.stats.seatsHint} /></Col>
          <Col xs={24} sm={12} xl={6}><StatCard label={x.stats.domains} value={d?.domains} icon={<GlobalOutlined />} tone="pink" loading={dash.isLoading} hint={x.stats.domainsHint} /></Col>
          <Col xs={24} sm={12} xl={6}><StatCard label={x.stats.superAdmins} value={d?.superAdmins} icon={<CrownOutlined />} tone="amber" loading={dash.isLoading} hint={x.stats.superAdminsHint} /></Col>

          <Col xs={24} xl={10}>
            <GlassCard title={x.byStatus} style={{ height: '100%' }}>
              {d ? <StatusBreakdown segments={TENANT_STATUS_SEGMENTS(d.tenants)} /> : <Skeleton active />}
            </GlassCard>
          </Col>
          <Col xs={24} xl={14}>
            <GlassCard title={x.recent} extra={<Link href="/admin/tenants"><Button type="link" size="small">{x.viewAll}</Button></Link>} style={{ height: '100%' }}>
              {recent.isLoading ? (
                <Skeleton active avatar paragraph={{ rows: 3 }} />
              ) : !recent.data?.items.length ? (
                <Empty description={x.noBusinesses} image={Empty.PRESENTED_IMAGE_SIMPLE}>
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>{x.onboardFirst}</Button>
                </Empty>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {recent.data.items.map((t) => (
                    <Link key={t.id} href={`/admin/tenants/${t.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 12px', borderRadius: 14, transition: 'background .2s' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.04)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <Avatar shape="square" size={40} style={{ borderRadius: 12, background: 'linear-gradient(135deg,#312e81,#7c5cff)', fontWeight: 700 }}>{initials(t.tenantName)}</Avatar>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.tenantName}</div>
                          <div className="dim mono" style={{ fontSize: 12 }}>{t.tenantSlug}</div>
                        </div>
                        <StatusPill status={t.status} />
                        <span className="dim" style={{ fontSize: 12, width: 90, textAlign: 'right' }}>{fromNow(t.createdAt)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </GlassCard>
          </Col>
        </Row>
      </Stagger>

      <CreateTenantModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
