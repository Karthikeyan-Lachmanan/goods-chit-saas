'use client';

import { ArrowRightOutlined, LockOutlined, MailOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Result } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { homeFor } from '@/components/layouts/RequireAuth';
import { PublicAuthLayout } from '@/components/layouts/PublicAuthLayout';
import { Splash } from '@/components/layouts/Splash';
import { FindBusiness } from '@/features/customers/FindBusiness';
import { useBusinessContext, usePublicBranding, useSendOtp } from '@/features/customers/public-api';
import { ApiError, errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';
import { useI18n } from '@/i18n';

function CustomerLogin() {
  const { t } = useI18n();
  const a = t.auth;
  const biz = useBusinessContext();
  const branding = usePublicBranding();
  const { login, status, me } = useAuth();
  const sendOtp = useSendOtp();
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<ApiError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === 'authenticated' && me) router.replace(homeFor(me.scope));
  }, [status, me, router]);

  if (!biz.ready || status === 'loading' || status === 'authenticated' || (biz.hasBusiness && branding.isLoading)) return <Splash />;

  if (!biz.hasBusiness) {
    return (
      <PublicAuthLayout title={a.customer.title} subtitle={a.customer.findSubtitle}>
        <FindBusiness action="login" />
      </PublicAuthLayout>
    );
  }
  if (!branding.data) {
    return (
      <PublicAuthLayout title={a.businessNotFound}>
        <Result status="404" subTitle={a.businessUnavailable} />
      </PublicAuthLayout>
    );
  }
  const b = branding.data;

  const onFinish = async (v: { email: string; password: string }) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(v.email, v.password, { accountType: 'customer' });
      const next = params.get('next');
      router.replace(next && next.startsWith('/portal') && !next.startsWith('//') ? next : '/portal');
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'email_verification_required') {
        await sendOtp.mutateAsync(v.email).catch(() => undefined);
        router.push(`/verify-email?email=${encodeURIComponent(v.email.trim().toLowerCase())}&delivery=sent`);
        return;
      }
      setError(err);
      setSubmitting(false);
    }
  };

  return (
    <PublicAuthLayout
      branding={b}
      title={a.customer.welcomeBack}
      subtitle={a.customer.subtitle(b.displayName)}
      footer={
        <span className="dim">
          {b.registration.open && <>{a.customer.newHere} <Link href="/join">{a.customer.join}</Link> · </>}
          <Link href="/login">{a.staffSignIn}</Link>
          <span style={{ display: 'block', marginTop: 8 }}>{a.customer.memberHint} <Link href="/my-chit">{a.customer.myChit}</Link></span>
        </span>
      }
    >
      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 18 }} />
          </motion.div>
        )}
      </AnimatePresence>
      <Form layout="vertical" requiredMark={false} onFinish={onFinish} disabled={submitting} size="large">
        <Form.Item name="email" label={a.email} rules={[{ required: true, type: 'email', message: a.emailInvalid }]}>
          <Input prefix={<MailOutlined className="dim" />} autoComplete="username" autoFocus inputMode="email" />
        </Form.Item>
        <Form.Item name="password" label={a.password} rules={[{ required: true, message: a.passwordRequired }]} style={{ marginBottom: 8 }}>
          <Input.Password prefix={<LockOutlined className="dim" />} autoComplete="current-password" />
        </Form.Item>
        <div style={{ textAlign: 'right', marginBottom: 18 }}>
          <Link href="/forgot-password?type=customer" style={{ fontSize: 13 }}>{a.forgotPassword}</Link>
        </div>
        <Button type="primary" htmlType="submit" block loading={submitting} icon={<ArrowRightOutlined />} iconPlacement="end" style={{ height: 50 }}>
          {a.signIn}
        </Button>
      </Form>
    </PublicAuthLayout>
  );
}

/** ?workspace=<slug> selects the business on the central portal. */
function WorkspaceGate({ children }: { children: React.ReactNode }) {
  const params = useSearchParams();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ws = params.get('workspace');
    if (ws && currentHostKind() === 'platform') centralTenant.set(ws.toLowerCase());
    setReady(true);
  }, [params]);
  return ready ? <>{children}</> : <Splash />;
}

export default function CustomerLoginPage() {
  return (
    <Suspense fallback={<Splash />}>
      <WorkspaceGate>
        <CustomerLogin />
      </WorkspaceGate>
    </Suspense>
  );
}
