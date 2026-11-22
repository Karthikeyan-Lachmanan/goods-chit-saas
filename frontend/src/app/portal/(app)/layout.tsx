'use client';

import { LogoutOutlined } from '@ant-design/icons';
import { App, Avatar, Dropdown } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { RequireAuth } from '@/components/layouts/RequireAuth';
import { useApplyBranding, usePublicBranding } from '@/features/customers/public-api';
import { LanguageSwitch } from '@/components/common/LanguageSwitch';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import { initials } from '@/utils/format';

function CustomerShell({ children }: { children: ReactNode }) {
  const { me, logout } = useAuth();
  const { t } = useI18n();
  const { message } = App.useApp();
  const router = useRouter();
  const branding = usePublicBranding();
  useApplyBranding(branding.data);

  const onLogout = async () => {
    await logout();
    message.success(t.shell.signedOut);
    router.replace('/portal/login');
  };

  return (
    <div style={{ minHeight: '100vh' }}>
      <motion.header
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass"
        style={{ position: 'sticky', top: 14, zIndex: 20, margin: '14px auto 0', width: 'calc(100% - 28px)', maxWidth: 1120, height: 64, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px 0 18px' }}
      >
        <Link href="/portal" style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
          <BrandMark label={branding.data?.displayName ?? me?.tenant?.tenantName ?? ''} logoUrl={branding.data?.logoUrl ?? me?.tenant?.logoUrl} />
        </Link>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
        <LanguageSwitch size="small" />
        {me && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'who', disabled: true, label: <div><div style={{ fontWeight: 700 }}>{me.user.name}</div><div className="dim" style={{ fontSize: 12 }}>{me.customer?.customerNumber}</div></div> },
                { type: 'divider' },
                { key: 'out', icon: <LogoutOutlined />, danger: true, label: t.shell.signOut, onClick: onLogout },
              ],
            }}
          >
            <button type="button" aria-label={t.shell.accountMenu} style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 4, borderRadius: 14 }}>
              <Avatar size={38} style={{ background: 'linear-gradient(135deg, var(--violet), var(--cyan-2))', fontWeight: 700 }}>{initials(me.user.name)}</Avatar>
            </button>
          </Dropdown>
        )}
        </span>
      </motion.header>
      <main style={{ maxWidth: 1120, margin: '0 auto', padding: 'clamp(28px, 4vw, 44px) 16px 64px' }}>{children}</main>
    </div>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth scope="customer">
      <CustomerShell>{children}</CustomerShell>
    </RequireAuth>
  );
}
