'use client';

import { ArrowRightOutlined, LockOutlined, MailOutlined, ShopOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Segmented } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { homeFor } from '@/components/layouts/RequireAuth';
import { Splash } from '@/components/layouts/Splash';
import { LanguageSwitch } from '@/components/common/LanguageSwitch';
import { usePublicTenant } from '@/features/tenants/usePublicTenant';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { AuthScope } from '@/types/api';
import { currentHostKind, PLATFORM_NAME, type HostKind } from '@/services/tenant/host-context';
import { useI18n } from '@/i18n';

type Mode = 'platform' | 'workspace';

/** Decorative animated rings for the brand panel. */
function Orbit() {
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
      {[340, 480, 620].map((size, i) => (
        <motion.div
          key={size}
          animate={{ rotate: i % 2 ? -360 : 360 }}
          transition={{ repeat: Infinity, duration: 40 + i * 18, ease: 'linear' }}
          style={{ position: 'absolute', width: size, height: size, borderRadius: '50%', border: '1px solid var(--line)' }}
        >
          <span style={{ position: 'absolute', top: -5, left: '50%', width: 10, height: 10, borderRadius: '50%', background: ['var(--violet-2)', '#22d3ee', 'var(--pink-2)'][i], boxShadow: `0 0 18px ${['var(--violet-2)', '#22d3ee', 'var(--pink-2)'][i]}` }} />
        </motion.div>
      ))}
    </div>
  );
}

function LoginInner() {
  const { login, status, me } = useAuth();
  const { t } = useI18n();
  const a = t.auth;
  const router = useRouter();
  const params = useSearchParams();
  const [host, setHost] = useState<HostKind | null>(null);
  const [mode, setMode] = useState<Mode>('platform');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const tenant = usePublicTenant();

  useEffect(() => setHost(currentHostKind()), []);

  const next = params.get('next');
  const destination = (scope: AuthScope) => {
    const home = homeFor(scope);
    // Only follow same-app relative paths that belong to the signed-in experience.
    return next && next.startsWith(home) && !next.startsWith('//') ? next : home;
  };

  useEffect(() => {
    if (status === 'authenticated' && me) router.replace(destination(me.scope));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, me]);

  if (!host || status === 'loading' || status === 'authenticated') return <Splash label={a.staff.checking} />;

  const workspaceName = host === 'tenant' ? tenant.data?.name : null;

  const onFinish = async (v: { email: string; password: string; slug?: string }) => {
    setError(null);
    setSubmitting(true);
    try {
      const slug = host === 'platform' && mode === 'workspace' ? v.slug?.trim().toLowerCase() : null;
      const profile = await login(v.email, v.password, { workspaceSlug: slug ?? null, accountType: 'staff' });
      router.replace(destination(profile.scope));
    } catch (e) {
      setError(errorMessage(e));
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))' }}>
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 5 }}><LanguageSwitch size="small" /></div>
      <section style={{ position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 'clamp(28px, 5vw, 56px)', minHeight: 320 }}>
        <Orbit />
        <Link href="/" style={{ color: 'inherit', textDecoration: 'none', position: 'relative' }}>
          <BrandMark label={workspaceName ?? PLATFORM_NAME} />
        </Link>
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} style={{ position: 'relative', maxWidth: 480 }}>
          <h1 style={{ fontSize: 'clamp(34px, 4.4vw, 52px)', lineHeight: 1.05, letterSpacing: '-0.02em', fontWeight: 800, margin: '0 0 16px' }}>
            {workspaceName ? <>{a.staff.welcomeBack}<span className="text-gradient">{workspaceName}</span></> : <>{a.staff.heroA}<span className="text-gradient">{a.staff.heroB}</span></>}
          </h1>
          <p className="dim" style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>
            {a.staff.lead}
          </p>
        </motion.div>
        <span className="dim" style={{ position: 'relative', fontSize: 12.5 }}>{a.staff.protected}</span>
      </section>

      <section style={{ display: 'grid', placeItems: 'center', padding: 'clamp(20px, 4vw, 48px)' }}>
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="glass"
          style={{ width: '100%', maxWidth: 440, padding: 'clamp(26px, 4vw, 40px)', borderRadius: 28 }}
        >
          <h2 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em' }}>{a.signIn}</h2>
          <p className="dim" style={{ margin: '8px 0 24px' }}>
            {host === 'tenant' ? a.staff.tenantHint : mode === 'platform' ? a.staff.platformHint : a.staff.workspaceHint}
          </p>

          {host === 'platform' && (
            <Segmented
              block
              value={mode}
              onChange={(v) => { setMode(v as Mode); setError(null); }}
              options={[{ label: a.platformAdmin, value: 'platform' }, { label: a.businessWorkspace, value: 'workspace' }]}
              style={{ marginBottom: 22 }}
            />
          )}

          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                <Alert type="error" showIcon title={error} style={{ marginBottom: 18 }} />
              </motion.div>
            )}
          </AnimatePresence>

          <Form layout="vertical" requiredMark={false} onFinish={onFinish} disabled={submitting} size="large">
            <AnimatePresence initial={false}>
              {host === 'platform' && mode === 'workspace' && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  <Form.Item name="slug" label={a.workspace} rules={[{ required: true, message: a.workspaceRequired }, { pattern: /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/i, message: a.workspacePattern }]}>
                    <Input prefix={<ShopOutlined className="dim" />} placeholder={a.workspacePlaceholder} autoComplete="organization" />
                  </Form.Item>
                </motion.div>
              )}
            </AnimatePresence>
            <Form.Item name="email" label={a.email} rules={[{ required: true, type: 'email', message: a.emailInvalid }]}>
              <Input prefix={<MailOutlined className="dim" />} placeholder={a.staff.emailPlaceholder} autoComplete="username" autoFocus />
            </Form.Item>
            <Form.Item name="password" label={a.password} rules={[{ required: true, message: a.passwordRequired }]}>
              <Input.Password prefix={<LockOutlined className="dim" />} placeholder="••••••••••" autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting} icon={<ArrowRightOutlined />} iconPlacement="end" style={{ marginTop: 6, height: 50 }}>
              {a.continue}
            </Button>
          </Form>
          <p style={{ fontSize: 13, marginTop: 22, marginBottom: 0, textAlign: 'center' }}>
            <Link href="/forgot-password?type=staff">{a.forgotYourPassword}</Link>
            {host === 'tenant' && (
              <>
                <span className="dim"> · </span>
                <Link href="/portal/login">{a.customerSignIn}</Link>
              </>
            )}
          </p>
        </motion.div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Splash />}>
      <LoginInner />
    </Suspense>
  );
}
