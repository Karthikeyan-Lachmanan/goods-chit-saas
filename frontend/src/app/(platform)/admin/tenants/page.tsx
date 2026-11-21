'use client';

import { PlusOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { Avatar, Button, Input, Segmented, Table } from 'antd';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { CreateTenantModal } from '@/features/tenants/CreateTenantModal';
import { useTenants } from '@/features/tenants/platform-api';
import type { Tenant, TenantStatus } from '@/types/api';
import { formatDate, initials } from '@/utils/format';
import { useI18n } from '@/i18n';

type Filter = 'ALL' | TenantStatus;

export default function TenantsPage() {
  const router = useRouter();
  const { t: tr } = useI18n();
  const x = tr.admin.list;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [status, setStatus] = useState<Filter>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isFetching } = useTenants({ page, pageSize, status: status === 'ALL' ? undefined : status, search: search || undefined });

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={x.subtitle}
        actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>{tr.admin.onboard}</Button>}
      />
      <Stagger>
        <GlassCard padding={0}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', padding: 18 }}>
            <Input
              allowClear
              prefix={<SearchOutlined className="dim" />}
              placeholder={x.search}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{ maxWidth: 340 }}
              aria-label={x.searchLabel}
            />
            <Segmented<Filter>
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={(['ALL', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'] as const).map((k) => ({ label: x.tabs[k], value: k }))}
            />
          </div>
          <Table<Tenant>
            rowKey="id"
            loading={isFetching && !data}
            dataSource={data?.items}
            scroll={{ x: 760 }}
            onRow={(t) => ({ onClick: () => router.push(`/admin/tenants/${t.id}`), style: { cursor: 'pointer' } })}
            pagination={{
              current: page,
              pageSize,
              total: data?.total,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              onChange: (p, s) => { setPage(p); setPageSize(s); },
              showTotal: (n) => x.count(n),
              style: { padding: '0 18px' },
            }}
            locale={{ emptyText: search || status !== 'ALL' ? x.noMatch : x.empty }}
            columns={[
              {
                title: x.col.business,
                key: 'name',
                render: (_, t) => (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <Avatar shape="square" size={40} style={{ borderRadius: 12, background: 'linear-gradient(135deg,#312e81,#7c5cff)', fontWeight: 700 }}>{initials(t.tenantName)}</Avatar>
                    <div>
                      <div style={{ fontWeight: 700 }}>{t.tenantName}</div>
                      <div className="dim mono" style={{ fontSize: 12 }}>{t.tenantSlug}</div>
                    </div>
                  </div>
                ),
              },
              { title: x.col.status, dataIndex: 'status', width: 160, render: (s: TenantStatus) => <StatusPill status={s} /> },
              { title: x.col.contact, key: 'contact', render: (_, t) => <span className="dim">{t.contactEmail ?? t.contactPhone ?? '—'}</span> },
              { title: x.col.onboarded, dataIndex: 'createdAt', width: 150, render: (v: string) => <span className="dim">{formatDate(v)}</span> },
              { key: 'go', width: 48, render: () => <RightOutlined className="dim" /> },
            ]}
          />
        </GlassCard>
      </Stagger>
      <CreateTenantModal open={creating} onClose={() => setCreating(false)} onCreated={(id) => router.prefetch(`/admin/tenants/${id}`)} />
    </>
  );
}
