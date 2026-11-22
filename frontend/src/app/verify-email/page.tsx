'use client';

import { MailOutlined, ReloadOutlined, SafetyCertificateFilled } from '@ant-design/icons';
import { Alert, App, Button, Input } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { PublicAuthLayout } from '@/components/layouts/PublicAuthLayout';
import { Splash } from '@/components/layouts/Splash';
import { usePublicBranding, useSendOtp, useVerifyOtp } from '@/features/customers/public-api';
import { ApiError, errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { useI18n } from '@/i18n';

const COOLDOWN = 60;

function VerifyInner() {
  const { t } = useI18n();
  const v = t.auth.verify;
  const params = useSearchParams();
  const router = useRouter();
  const { message } = App.useApp();
  const { status, me, adoptSession, reload } = useAuth();
  const branding = usePublicBranding();
  const send = useSendOtp();
  const verify = useVerifyOtp();

  const email = params.get('email') ?? me?.user.email ?? '';
  const delivery = params.get('delivery');
  const [code, setCode] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [cooldown, setCooldown] = useState(delivery === 'sent' || delivery === 'queued' ? COOLDOWN : 0);
  const [done, setDone] = useState(false);
  const submitted = useRef('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const onVerify = async (otp: string) => {
    if (otp.length !== 6 || submitted.current === otp) return;
    submitted.current = otp;
    setError(null);
    try {
      const res = await verify.mutateAsync({ email, otp });
      setDone(true);
      if (res.session) await adoptSession(res.session.accessToken);
      else if (status === 'authenticated') await reload();
      setTimeout(() => router.replace(res.session || status === 'authenticated' ? '/portal' : '/portal/login'), 900);
    } catch (e) {
      setError(e as ApiError);
      setCode('');
      submitted.current = '';
    }
  };

  const onResend = async () => {
    setError(null);
    try {
      const r = await send.mutateAsync(email);
      setCooldown(r.cooldownSeconds || COOLDOWN);
      message.success(v.newCode);
    } catch (e) {
      const err = e as ApiError;
      const wait = Number(err.details?.retryAfterSeconds);
      if (wait > 0) setCooldown(Math.min(wait, 3600));
      setError(err);
    }
  };

  if (!email) {
    return (
      <PublicAuthLayout branding={branding.data} title={v.title} subtitle={v.noEmail}>
        <Link href="/portal/login"><Button block size="large">{t.auth.signIn}</Button></Link>
      </PublicAuthLayout>
    );
  }

  const remaining = Number(error?.details?.attemptsRemaining);

  return (
    <PublicAuthLayout
      branding={branding.data}
      title={v.check}
      subtitle={v.sentTo(email)}
      footer={<span className="dim">{v.wrongEmail} <Link href="/register">{v.registerAgain}</Link></span>}
    >
      <AnimatePresence mode="wait">
        {done ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: 'center', padding: '18px 0 6px' }}>
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 15 }} style={{ fontSize: 56, color: 'var(--c-green)' }}>
              <SafetyCertificateFilled />
            </motion.div>
            <div style={{ fontWeight: 700, fontSize: 18, marginTop: 8 }}>{v.verified}</div>
            <div className="dim">{v.taking}</div>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {delivery === 'failed' && !error && (
              <Alert type="warning" showIcon title={v.sendFailed} style={{ marginBottom: 18 }} />
            )}
            {delivery === 'rate_limited' && !error && (
              <Alert type="info" showIcon title={v.rateLimited} style={{ marginBottom: 18 }} />
            )}
            {error && (
              <Alert
                type="error"
                showIcon
                title={errorMessage(error)}
                description={Number.isFinite(remaining) ? v.attemptsLeft(remaining) : undefined}
                style={{ marginBottom: 18 }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0 22px' }}>
              <Input.OTP
                length={6}
                size="large"
                value={code}
                onChange={(v) => {
                  setCode(v);
                  void onVerify(v);
                }}
                disabled={verify.isPending}
                autoFocus
                formatter={(s) => s.replace(/\D/g, '')}
                aria-label={v.codeLabel}
              />
            </div>
            <Button type="primary" block size="large" loading={verify.isPending} disabled={code.length !== 6} onClick={() => onVerify(code)} style={{ height: 50 }}>
              {v.submit}
            </Button>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 18 }}>
              <MailOutlined className="dim" />
              <span className="dim">{v.didntGet}</span>
              <Button type="link" icon={<ReloadOutlined />} disabled={cooldown > 0} loading={send.isPending} onClick={onResend} style={{ padding: 0 }}>
                {cooldown > 0 ? v.resendIn(cooldown) : v.resend}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PublicAuthLayout>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<Splash />}>
      <VerifyInner />
    </Suspense>
  );
}
