'use client';

import { ArrowRightOutlined, CheckCircleFilled } from '@ant-design/icons';
import { Alert, Button, Form, Result } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PublicAuthLayout } from '@/components/layouts/PublicAuthLayout';
import { Splash } from '@/components/layouts/Splash';
import { ApiError, errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { FindBusiness } from './FindBusiness';
import { RegisterFields } from './RegisterFields';
import { RegisterInput, useBusinessContext, usePublicBranding, useRegister } from './public-api';
import { useI18n } from '@/i18n';

function FlowSteps({ verify, approve }: { verify: boolean; approve: boolean }) {
  const { t } = useI18n();
  const st = t.auth.register.steps;
  const steps = [st.create, ...(verify ? [st.verify] : []), ...(approve ? [st.approval] : []), st.join];
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 22 }} aria-label={t.auth.register.stepsLabel}>
      {steps.map((s, i) => (
        <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999, background: i === 0 ? 'rgb(var(--violet-rgb) / 0.2)' : 'var(--surface-2)', color: i === 0 ? '#ddd6fe' : 'var(--text-dim)' }}>
          {i + 1}. {s}
        </span>
      ))}
    </div>
  );
}

/** Shared by the tenant-domain /register page and the central-portal /register/[slug] page. */
export function RegisterView() {
  const { t } = useI18n();
  const g = t.auth.register;
  const biz = useBusinessContext();
  const branding = usePublicBranding();
  const register = useRegister();
  const { adoptSession } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [form] = Form.useForm<RegisterInput & { confirm: string }>();

  if (!biz.ready || (biz.hasBusiness && branding.isLoading)) return <Splash />;

  if (!biz.hasBusiness) {
    return (
      <PublicAuthLayout title={g.joinBusiness} subtitle={g.findSubtitle}>
        <FindBusiness action="register" />
      </PublicAuthLayout>
    );
  }
  if (branding.isError || !branding.data) {
    return (
      <PublicAuthLayout title={t.auth.businessNotFound}>
        <Result status="404" subTitle={g.unavailable} extra={<Link href="/register">{g.tryAnother}</Link>} />
      </PublicAuthLayout>
    );
  }

  const b = branding.data;
  if (!b.registration.open) {
    return (
      <PublicAuthLayout branding={b} title={g.closed} subtitle={g.closedBody(b.displayName)}>
        <Link href="/portal/login"><Button block size="large">{g.alreadyCustomer}</Button></Link>
      </PublicAuthLayout>
    );
  }

  const onFinish = async (v: RegisterInput & { confirm: string }) => {
    setError(null);
    const { confirm: _c, ...input } = v;
    void _c;
    try {
      const res = await register.mutateAsync(input);
      if (res.status === 'PENDING_VERIFICATION') {
        router.push(`/verify-email?email=${encodeURIComponent(res.email)}&delivery=${res.otpDelivery ?? 'sent'}`);
        return;
      }
      if (res.session) await adoptSession(res.session.accessToken);
      router.replace('/portal');
    } catch (e) {
      setError(e as Error);
    }
  };

  const exists = error instanceof ApiError && error.code === 'account_exists';

  return (
    <PublicAuthLayout
      branding={b}
      width={560}
      title={<>{g.titleA}<span className="text-gradient">{b.displayName}</span>{g.titleB}</>}
      subtitle={g.subtitle}
      footer={
        <span className="dim">
          {g.alreadyRegistered} <Link href="/portal/login">{t.auth.signIn}</Link>
          <span style={{ display: 'block', marginTop: 8 }}><Link href="/join">{g.quickJoin}</Link></span>
        </span>
      }
    >
      <FlowSteps verify={b.registration.requiresEmailVerification} approve={b.registration.requiresApproval} />
      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <Alert
              type={exists ? 'info' : 'error'}
              showIcon
              title={errorMessage(error)}
              action={exists ? <Link href="/portal/login"><Button size="small">{t.auth.signIn}</Button></Link> : undefined}
              style={{ marginBottom: 18 }}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <Form form={form} layout="vertical" requiredMark={false} onFinish={onFinish} disabled={register.isPending} size="large">
        <RegisterFields />
        <Button type="primary" htmlType="submit" block loading={register.isPending} icon={<ArrowRightOutlined />} iconPlacement="end" style={{ height: 50 }}>
          {g.create}
        </Button>
        {b.registration.requiresEmailVerification && (
          <p className="dim" style={{ fontSize: 12.5, margin: '14px 0 0', textAlign: 'center' }}>
            <CheckCircleFilled style={{ color: 'var(--c-green)', marginRight: 6 }} />{g.codeNote}
          </p>
        )}
      </Form>
    </PublicAuthLayout>
  );
}
