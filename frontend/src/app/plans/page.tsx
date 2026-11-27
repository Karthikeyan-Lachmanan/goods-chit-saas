'use client';

import { GiftOutlined } from '@ant-design/icons';
import { Button, Empty, Result } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { LanguageSwitch } from '@/components/common/LanguageSwitch';
import { useI18n } from '@/i18n';
import { GlassCard, Stagger, fadeUp } from '@/components/common/Glass';
import { Splash } from '@/components/layouts/Splash';
import { FindBusiness } from '@/features/customers/FindBusiness';
import { PaymentInfo } from '@/features/customers/PaymentInfo';
import { useApplyBranding, useBusinessContext, usePublicBranding } from '@/features/customers/public-api';
import { PublicPlanCardView } from '@/features/plans/PublicPlanCard';
import { usePublicPlans } from '@/features/plans/plans-api';
import { useAuth } from '@/services/auth/AuthProvider';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';

function Catalogue() {
  const { t } = useI18n();
  const k = t.site.catalogue;
  const router = useRouter();
  const biz = useBusinessContext();
  const branding = usePublicBranding();
  const plans = usePublicPlans(biz.ready && biz.hasBusiness);
  const { me } = useAuth();
  useApplyBranding(branding.data);

  if (!biz.ready || (biz.hasBusiness && (branding.isLoading || plans.isLoading))) return <Splash label={t.common.loading} />;
  if (!biz.hasBusiness) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
        <GlassCard initial="hidden" animate="show" padding={32} style={{ maxWidth: 460, width: '100%' }}>
          <h1 style={{ marginTop: 0, fontSize: 24 }}>{t.site.gate.joinTitle}</h1>
          <p className="dim">{t.site.gate.joinSubtitle}</p>
          <FindBusiness action="register" />
        </GlassCard>
      </div>
    );
  }
  if (!branding.data) return <Result status="404" title={t.site.gate.notFound} />;
  const b = branding.data;

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '0 16px 80px' }}>
      <div className="glass" style={{ position: 'sticky', top: 16, zIndex: 10, margin: '16px 0 0', height: 64, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px 0 20px' }}>
        <Link href="/" style={{ color: 'inherit', textDecoration: 'none' }}><BrandMark label={b.displayName} logoUrl={b.logoUrl} /></Link>
        <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
          <LanguageSwitch size="small" />
          {me?.scope === 'customer' ? <Link href="/portal"><Button>{k.myAccount}</Button></Link> : <Link href="/my-chit"><Button>{k.myChit}</Button></Link>}
        </span>
      </div>
      <Stagger style={{ textAlign: 'center', padding: 'clamp(48px, 8vw, 96px) 0 40px' }}>
        <motion.div variants={fadeUp} className="eyebrow"><GiftOutlined /> {k.eyebrow}</motion.div>
        <motion.h1 variants={fadeUp} style={{ fontSize: 'clamp(34px, 5vw, 56px)', lineHeight: 1.05, fontWeight: 800, letterSpacing: '-0.025em', margin: '20px 0 14px' }}>
          {k.titleA}<span className="text-gradient">{k.titleB}</span>
        </motion.h1>
        <motion.p variants={fadeUp} className="dim" style={{ fontSize: 17, maxWidth: 560, margin: '0 auto' }}>
          {k.lead(b.displayName)}
        </motion.p>
      </Stagger>
      <PaymentInfo b={b} style={{ marginBottom: 24 }} />
      {!plans.data?.length ? (
        <GlassCard initial="hidden" animate="show" padding={48}>
          <Empty description={k.empty(b.displayName)} />
        </GlassCard>
      ) : (
        <Stagger style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 20 }}>
          {plans.data.map((p, i) => (
            <PublicPlanCardView key={p.id} plan={p} index={i} onSelect={() => router.push(`/join?plan=${p.id}`)} />
          ))}
        </Stagger>
      )}
    </div>
  );
}

/** ?workspace=<slug> selects the business on the central portal. */
function Gate() {
  const params = useSearchParams();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ws = params.get('workspace');
    if (ws && currentHostKind() === 'platform') centralTenant.set(ws.toLowerCase());
    setReady(true);
  }, [params]);
  return ready ? <Catalogue /> : <Splash />;
}

export default function PlansCataloguePage() {
  return (
    <Suspense fallback={<Splash />}>
      <Gate />
    </Suspense>
  );
}
