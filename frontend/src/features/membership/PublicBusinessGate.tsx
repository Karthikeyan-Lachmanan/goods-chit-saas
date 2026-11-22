'use client';

import { ArrowRightOutlined, ShopOutlined } from '@ant-design/icons';
import { Button, Form, Input, Result } from 'antd';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { GlassCard } from '@/components/common/Glass';
import { Splash } from '@/components/layouts/Splash';
import { LanguageSwitch } from '@/components/common/LanguageSwitch';
import { useApplyBranding, useBusinessContext, usePublicBranding } from '@/features/customers/public-api';
import { useI18n } from '@/i18n';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';
import type { PublicBranding } from '@/types/api';

/** Business picker for the central portal: reloads the page with ?workspace=<id>. */
function PickBusiness({ title, subtitle }: { title: string; subtitle: string }) {
  const { t } = useI18n();
  const g = t.site.gate;
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div style={{ position: 'fixed', top: 16, right: 16 }}><LanguageSwitch size="small" /></div>
      <GlassCard initial="hidden" animate="show" padding={32} style={{ maxWidth: 460, width: '100%' }}>
        <h1 style={{ marginTop: 0, fontSize: 24 }}>{title}</h1>
        <p className="dim">{subtitle}</p>
        <Form
          layout="vertical"
          requiredMark={false}
          onFinish={({ slug }: { slug: string }) => {
            const url = new URL(window.location.href);
            url.searchParams.set('workspace', slug.trim().toLowerCase());
            window.location.assign(url.toString());
          }}
        >
          <Form.Item name="slug" label={g.businessId} rules={[{ required: true, message: g.businessIdRequired }, { pattern: /^[a-z0-9-]{2,63}$/i, message: g.businessIdPattern }]}>
            <Input size="large" prefix={<ShopOutlined className="dim" />} placeholder={g.businessIdPlaceholder} autoFocus />
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block icon={<ArrowRightOutlined />} iconPlacement="end">{t.common.actions.continue}</Button>
        </Form>
      </GlassCard>
    </div>
  );
}

function Inner({ children, title, subtitle }: { children: (b: PublicBranding) => ReactNode; title: string; subtitle: string }) {
  const { t } = useI18n();
  const biz = useBusinessContext();
  const branding = usePublicBranding();
  useApplyBranding(branding.data);
  if (!biz.ready || (biz.hasBusiness && branding.isLoading)) return <Splash label={t.common.loading} />;
  if (!biz.hasBusiness) return <PickBusiness title={title} subtitle={subtitle} />;
  if (!branding.data) return <Result status="404" title={t.site.gate.notFound} extra={<Link href="/"><Button>{t.common.actions.home}</Button></Link>} />;
  return <>{children(branding.data)}</>;
}

/** ?workspace=<slug> selects the business on the central portal (before anything else reads it). */
function WorkspaceParam({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ws = params.get('workspace');
    if (ws && currentHostKind() === 'platform') centralTenant.set(ws.toLowerCase());
    setReady(true);
  }, [params]);
  return ready ? <>{children}</> : <Splash />;
}

/** Public, account-free customer pages (join, my chit): resolves the business and its branding. */
export function PublicBusinessGate(props: { children: (b: PublicBranding) => ReactNode; title: string; subtitle: string }) {
  // Titles come from the caller's dictionary so they follow the language switch.
  return (
    <Suspense fallback={<Splash />}>
      <WorkspaceParam><Inner {...props} /></WorkspaceParam>
    </Suspense>
  );
}

/** Header used by the public customer pages. */
export function PublicHeader({ b, right }: { b: PublicBranding; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '24px 4px', gap: 12, flexWrap: 'wrap' }}>
      <Link href="/" style={{ color: 'inherit', textDecoration: 'none' }}><BrandMark label={b.displayName} logoUrl={b.logoUrl} /></Link>
      <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <LanguageSwitch size="small" />
        {right}
      </span>
    </div>
  );
}
