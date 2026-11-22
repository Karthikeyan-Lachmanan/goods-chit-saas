'use client';

import { CheckCircleFilled, LockOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Result } from 'antd';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PublicAuthLayout } from '@/components/layouts/PublicAuthLayout';
import { Splash } from '@/components/layouts/Splash';
import { usePublicBranding, useResetPassword } from '@/features/customers/public-api';
import { errorMessage } from '@/services/api/client';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';
import type { AccountType } from '@/types/api';
import { useI18n } from '@/i18n';

function ResetInner() {
  const { t } = useI18n();
  const a = t.auth;
  const r = a.reset;
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const type: AccountType = params.get('type') === 'customer' ? 'customer' : 'staff';
  const [ready, setReady] = useState(false);
  const reset = useResetPassword();
  const branding = usePublicBranding(ready);

  // Links from the central portal carry the business ID so the right tenant is used.
  useEffect(() => {
    const ws = params.get('workspace');
    if (currentHostKind() === 'platform') centralTenant.set(ws ? ws.toLowerCase() : null);
    setReady(true);
  }, [params]);

  if (!ready) return <Splash />;
  const signIn = type === 'customer' ? '/portal/login' : '/login';

  if (!token) {
    return (
      <PublicAuthLayout branding={branding.data} title={r.incomplete}>
        <Result status="warning" subTitle={r.missingToken} extra={<Link href={`/forgot-password?type=${type}`}>{r.requestNew}</Link>} />
      </PublicAuthLayout>
    );
  }

  if (reset.isSuccess) {
    return (
      <PublicAuthLayout branding={branding.data} title={r.changed}>
        <Result
          icon={<CheckCircleFilled style={{ color: 'var(--c-green)' }} />}
          title={r.allSet}
          subTitle={r.changedBody}
          extra={<Link href={signIn}><Button type="primary" size="large">{a.signIn}</Button></Link>}
        />
      </PublicAuthLayout>
    );
  }

  return (
    <PublicAuthLayout branding={branding.data} title={r.choose} subtitle={r.min} footer={<Link href={signIn}>{a.backToSignIn}</Link>}>
      {reset.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(reset.error)}
          action={<Link href={`/forgot-password?type=${type}`}><Button size="small">{r.newLink}</Button></Link>}
          style={{ marginBottom: 18 }}
        />
      )}
      <Form layout="vertical" requiredMark={false} size="large" disabled={reset.isPending} onFinish={(v: { password: string }) => reset.mutate({ token, password: v.password, accountType: type })}>
        <Form.Item name="password" label={r.newPassword} rules={[{ required: true }, { min: 10, message: r.atLeast10 }, { max: 200 }]} hasFeedback>
          <Input.Password prefix={<LockOutlined className="dim" />} autoComplete="new-password" autoFocus />
        </Form.Item>
        <Form.Item
          name="confirm"
          label={r.confirm}
          dependencies={['password']}
          hasFeedback
          rules={[
            { required: true },
            ({ getFieldValue }) => ({ validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error(r.mismatch))) }),
          ]}
        >
          <Input.Password prefix={<LockOutlined className="dim" />} autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" block loading={reset.isPending} style={{ height: 50 }}>
          {r.submit}
        </Button>
      </Form>
    </PublicAuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Splash />}>
      <ResetInner />
    </Suspense>
  );
}
