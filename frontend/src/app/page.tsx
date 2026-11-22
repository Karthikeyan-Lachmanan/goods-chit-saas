'use client';

import {
  ArrowRightOutlined, AuditOutlined, CalendarOutlined, DeploymentUnitOutlined, GiftOutlined, SafetyCertificateOutlined,
  ShopOutlined, WalletOutlined,
} from '@ant-design/icons';
import { Button, Result } from 'antd';
import dayjs from 'dayjs';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrandMark, LogoImage } from '@/components/common/BrandMark';
import { LanguageSwitch } from '@/components/common/LanguageSwitch';
import { useI18n } from '@/i18n';
import { GlassCard, Stagger, fadeUp } from '@/components/common/Glass';
import { Splash } from '@/components/layouts/Splash';
import { homeFor } from '@/components/layouts/RequireAuth';
import { useApplyBranding, usePublicBranding } from '@/features/customers/public-api';
import { useAuth } from '@/services/auth/AuthProvider';
import { currentHostKind, PLATFORM_HOST, PLATFORM_NAME, type HostKind } from '@/services/tenant/host-context';
import { alpha } from '@/utils/color';

/** Icons and colours; the words come from the dictionary (same order). */
const FEATURE_STYLE = [
  { icon: <ShopOutlined />, tone: 'var(--violet)' },
  { icon: <CalendarOutlined />, tone: '#22d3ee' },
  { icon: <WalletOutlined />, tone: 'var(--pink-2)' },
  { icon: <SafetyCertificateOutlined />, tone: '#34d399' },
  { icon: <GiftOutlined />, tone: '#fbbf24' },
  { icon: <AuditOutlined />, tone: 'var(--violet-2)' },
];

/** Illustrative only: shows the kind of irregular schedule the plan builder supports. */
const SAMPLE_SCHEDULE = [
  { n: 1, month: 0, amount: 1000, state: 'PAID' },
  { n: 2, month: 1, amount: 1000, state: 'PAID' },
  { n: 3, month: 2, amount: 1000, state: 'DUE' },
  { n: 4, month: 3, amount: 1000, state: 'UPCOMING' },
];

function TopBar({ label, signInHref = '/login', logoUrl }: { label: string; signInHref?: string; logoUrl?: string | null }) {
  const { t } = useI18n();
  return (
    <motion.div
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="glass"
      style={{ position: 'sticky', top: 16, zIndex: 10, margin: '16px auto 0', maxWidth: 1180, height: 64, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px 0 20px', width: 'calc(100% - 32px)' }}
    >
      <BrandMark label={label} logoUrl={logoUrl} />
      <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
        <LanguageSwitch size="small" />
        <Link href={signInHref}>
          <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end">{t.site.signIn}</Button>
        </Link>
      </span>
    </motion.div>
  );
}

function SchedulePreview() {
  const { t } = useI18n();
  const p = t.site.platform;
  const colors: Record<string, string> = { PAID: '#34d399', DUE: '#fbbf24', UPCOMING: 'var(--text-dim)' };
  const start = dayjs().startOf('month').date(5);
  return (
    <motion.div
      initial={{ opacity: 0, y: 30, rotateX: 12 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.9, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      style={{ perspective: 1200 }}
    >
      <motion.div animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 7, ease: 'easeInOut' }} className="glass" style={{ padding: 24, borderRadius: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontWeight: 700 }}>{p.samplePlan}</span>
          <span className="eyebrow" style={{ padding: '3px 10px', fontSize: 10.5 }}>{p.sample}</span>
        </div>
        <div className="dim" style={{ fontSize: 13, marginBottom: 18 }}>{p.sampleMeta}</div>
        <div style={{ display: 'grid', gap: 10 }}>
          {SAMPLE_SCHEDULE.map((r, i) => (
            <motion.div
              key={r.n}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.6 + i * 0.12, duration: 0.5 }}
              style={{ display: 'grid', gridTemplateColumns: '32px 1fr auto', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, background: 'var(--surface-1)', border: '1px solid var(--line)' }}
            >
              <span style={{ width: 30, height: 30, borderRadius: 10, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13, background: `${alpha(colors[r.state], 0.13)}`, color: colors[r.state] }}>{r.n}</span>
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>{start.add(r.month, 'month').format('DD MMM')}</span>
                <span style={{ fontSize: 12, color: colors[r.state] }}>{t.common.status[r.state]}</span>
              </span>
              <span style={{ fontWeight: 700 }}>₹{r.amount.toLocaleString('en-IN')}</span>
            </motion.div>
          ))}
        </div>
        <div style={{ marginTop: 18, height: 8, borderRadius: 99, background: 'var(--line)', overflow: 'hidden' }}>
          <motion.div initial={{ width: 0 }} animate={{ width: '50%' }} transition={{ delay: 1.2, duration: 1.2, ease: [0.22, 1, 0.36, 1] }} style={{ height: '100%', background: 'var(--grad)', borderRadius: 99 }} />
        </div>
        <div className="dim" style={{ fontSize: 12, marginTop: 8 }}>{p.sampleCollected}</div>
      </motion.div>
    </motion.div>
  );
}

function PlatformLanding() {
  const { t } = useI18n();
  const p = t.site.platform;
  return (
    <>
      <TopBar label={PLATFORM_NAME} />
      <section style={{ maxWidth: 1180, margin: '0 auto', padding: 'clamp(56px, 9vw, 110px) 24px 40px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 56, alignItems: 'center' }}>
        <Stagger>
          <motion.div variants={fadeUp} className="eyebrow"><DeploymentUnitOutlined /> {p.eyebrow}</motion.div>
          <motion.h1 variants={fadeUp} style={{ fontSize: 'clamp(40px, 6vw, 68px)', lineHeight: 1.02, letterSpacing: '-0.02em', fontWeight: 800, margin: '22px 0 20px' }}>
            {p.titleA}<span className="text-gradient">{p.titleB}</span>
          </motion.h1>
          <motion.p variants={fadeUp} className="dim" style={{ fontSize: 18, lineHeight: 1.6, maxWidth: 520, margin: 0 }}>
            {p.lead}
          </motion.p>
          <motion.div variants={fadeUp} style={{ display: 'flex', gap: 12, marginTop: 34, flexWrap: 'wrap' }}>
            <Link href="/login"><Button type="primary" size="large" icon={<ArrowRightOutlined />} iconPlacement="end">{p.signInWorkspace}</Button></Link>
            <Link href="/join"><Button size="large">{p.joinAsCustomer}</Button></Link>
          </motion.div>
        </Stagger>
        <SchedulePreview />
      </section>

      <section id="features" style={{ maxWidth: 1180, margin: '0 auto', padding: '40px 24px 100px' }}>
        <Stagger style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 18 }}>
          {p.features.map((f, i) => (
            <GlassCard key={f.title} interactive padding={26}>
              <span className="icon-orb" style={{ background: `linear-gradient(135deg, ${FEATURE_STYLE[i]!.tone}, ${alpha(FEATURE_STYLE[i]!.tone, 0.53)})`, color: FEATURE_STYLE[i]!.tone, marginBottom: 18 }}>
                <span style={{ color: '#fff', display: 'inline-flex' }}>{FEATURE_STYLE[i]!.icon}</span>
              </span>
              <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 8, letterSpacing: '-0.01em' }}>{f.title}</div>
              <div className="dim" style={{ lineHeight: 1.6 }}>{f.body}</div>
            </GlassCard>
          ))}
        </Stagger>
      </section>
      <footer className="dim" style={{ textAlign: 'center', padding: '0 24px 40px', fontSize: 13 }}>
        © {new Date().getFullYear()} {PLATFORM_NAME}
      </footer>
    </>
  );
}

function TenantLanding() {
  const { t } = useI18n();
  const x = t.site.tenant;
  const { data, isLoading, isError } = usePublicBranding();
  useApplyBranding(data);
  if (isLoading) return <Splash />;
  if (isError || !data) {
    const port = window.location.port ? `:${window.location.port}` : '';
    const platformUrl = `${window.location.protocol}//${PLATFORM_HOST}${port}/`;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <GlassCard padding={40} initial="hidden" animate="show">
          <Result
            status="404"
            title={x.unavailableTitle}
            subTitle={x.unavailableBody(window.location.hostname)}
            extra={<a href={platformUrl}><Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end">{x.goTo(PLATFORM_NAME)}</Button></a>}
          />
        </GlassCard>
      </div>
    );
  }
  return (
    <>
      <TopBar label={data.displayName} signInHref="/portal/login" logoUrl={data.logoUrl} />
      <section style={{ maxWidth: 900, margin: '0 auto', padding: 'clamp(64px, 12vw, 140px) 24px 60px', textAlign: 'center' }}>
        <Stagger>
          {data.logoUrl && (
            <motion.div variants={fadeUp} style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
              <LogoImage src={data.logoUrl} size={96} alt={data.displayName} />
            </motion.div>
          )}
          <motion.div variants={fadeUp} className="eyebrow">{x.welcome}</motion.div>
          <motion.h1 variants={fadeUp} style={{ fontSize: 'clamp(38px, 6vw, 64px)', lineHeight: 1.05, letterSpacing: '-0.02em', fontWeight: 800, margin: '22px 0 18px' }}>
            <span className="text-gradient">{data.displayName}</span>
          </motion.h1>
          <motion.p variants={fadeUp} className="dim" style={{ fontSize: 18, lineHeight: 1.6, margin: '0 auto', maxWidth: 560 }}>
            {x.lead}
          </motion.p>
          <motion.div variants={fadeUp} style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 34, flexWrap: 'wrap' }}>
            <Link href="/join"><Button type="primary" size="large" icon={<ArrowRightOutlined />} iconPlacement="end">{x.joinPlan}</Button></Link>
            <Link href="/plans"><Button size="large" icon={<GiftOutlined />}>{x.browsePlans}</Button></Link>
          </motion.div>
          <motion.p variants={fadeUp} className="dim" style={{ marginTop: 18, fontSize: 14 }}>
            {x.memberPrompt} <Link href="/my-chit">{x.memberLink}</Link>
          </motion.p>
          <motion.p variants={fadeUp} className="dim" style={{ marginTop: 40, fontSize: 13 }}>
            {t.site.workHere} <Link href="/login">{t.site.staffSignIn}</Link>
          </motion.p>
        </Stagger>
      </section>
    </>
  );
}

export default function Home() {
  const { t } = useI18n();
  const [host, setHost] = useState<HostKind | null>(null);
  const { status, me } = useAuth();
  useEffect(() => setHost(currentHostKind()), []);

  if (!host) return <Splash />;
  return (
    <>
      {host === 'platform' ? <PlatformLanding /> : <TenantLanding />}
      {status === 'authenticated' && me && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 30 }}>
          <Link href={homeFor(me.scope)}>
            <Button type="primary" size="large" shape="round" icon={<ArrowRightOutlined />} iconPlacement="end">{me.scope === 'platform' ? t.site.openAdmin : me.scope === 'customer' ? t.site.openMyAccount : t.site.openConsole}</Button>
          </Link>
        </motion.div>
      )}
    </>
  );
}
