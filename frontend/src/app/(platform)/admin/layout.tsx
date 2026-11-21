'use client';

import { DashboardOutlined, ShopOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { AppShell, type NavItem } from '@/components/layouts/AppShell';
import { RequireAuth } from '@/components/layouts/RequireAuth';
import { useI18n } from '@/i18n';
import { PLATFORM_NAME } from '@/services/tenant/host-context';

export default function PlatformLayout({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const nav: NavItem[] = [
    { href: '/admin', label: t.shell.nav.overview, icon: <DashboardOutlined />, exact: true },
    { href: '/admin/tenants', label: t.shell.nav.tenants, icon: <ShopOutlined /> },
  ];
  return (
    <RequireAuth scope="platform">
      <AppShell nav={nav} workspaceLabel={PLATFORM_NAME} workspaceSub={t.shell.platformAdmin}>
        {children}
      </AppShell>
    </RequireAuth>
  );
}
