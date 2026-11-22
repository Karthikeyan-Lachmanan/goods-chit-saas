'use client';

import { MailOutlined, SendOutlined, ShopOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Result, Segmented } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PublicAuthLayout } from '@/components/layouts/PublicAuthLayout';
import { Splash } from '@/components/layouts/Splash';
import { usePublicBranding, useForgotPassword } from '@/features/customers/public-api';
import { errorMessage } from '@/services/api/client';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';
import type { AccountType } from '@/types/api';
import { useI18n } from '@/i18n';

function ForgotInner() {
  const { t } = useI18n();
  const a = t.auth;
  const params = useSearchParams();
  const type: AccountType = params.get('type') === 'customer' ? 'customer' : 'staff';
  const [host, setHost] = useState<'platform' | 'tenant' | null>(null);
  const [scope, setScope] = useState<'platform' | 'workspace'>('platform');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const forgot = useForgotPassword();
  const branding = usePublicBranding();

  useEffect(() => {
    const h = currentHostKind();
    setHost(h);
    if (h === 'platform' && centralTenant.get()) setScope('workspace');
  }, []);

  if (!host) return <Splash />;
  const backHref = type === 'customer' ? '/portal/login' : '/login';

  const onFinish = async (v: { email: string; slug?: string }) => {
    // Staff on the central portal choose platform vs. a business workspace, as at sign-in.
    if (host === 'platform' && type === 'staff') centralTenant.set(scope === 'workspace' ? v.slug!.trim().toLowerCase() : null);
    await forgot.mutateAsync({ email: v.email, accountType: type });
    setSentTo(v.email);
  };

  return (
    <PublicAuthLayout
      branding={branding.data}
      title={a.forgot.title}
      subtitle={sentTo ? undefined : a.forgot.subtitle}
      footer={<Link href={backHref}>{a.backToSignIn}</Link>}
    >
      {sentTo ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Result
            icon={<SendOutlined style={{ color: 'var(--c-violet)' }} />}
            title={a.forgot.inbox}
            subTitle={a.forgot.sent(sentTo)}
          />
        </motion.div>
      ) : (
        <Form layout="vertical" requiredMark={false} size="large" onFinish={onFinish} disabled={forgot.isPending}>
          {host === 'platform' && type === 'staff' && (
            <>
              <Segmented
                block
                value={scope}
                onChange={(v) => setScope(v as 'platform' | 'workspace')}
                options={[{ label: a.platformAdmin, value: 'platform' }, { label: a.businessWorkspace, value: 'workspace' }]}
                style={{ marginBottom: 20 }}
              />
              {scope === 'workspace' && (
                <Form.Item name="slug" label={a.workspace} initialValue={centralTenant.get() ?? undefined} rules={[{ required: true, message: a.workspaceRequired }]}>
                  <Input prefix={<ShopOutlined className="dim" />} placeholder={a.workspacePlaceholder} />
                </Form.Item>
              )}
            </>
          )}
          {forgot.isError && <Alert type="error" showIcon title={errorMessage(forgot.error)} style={{ marginBottom: 16 }} />}
          <Form.Item name="email" label={a.email} rules={[{ required: true, type: 'email', message: a.emailInvalid }]}>
            <Input prefix={<MailOutlined className="dim" />} autoComplete="email" autoFocus />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={forgot.isPending} style={{ height: 50 }}>
            {a.forgot.send}
          </Button>
        </Form>
      )}
    </PublicAuthLayout>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<Splash />}>
      <ForgotInner />
    </Suspense>
  );
}
