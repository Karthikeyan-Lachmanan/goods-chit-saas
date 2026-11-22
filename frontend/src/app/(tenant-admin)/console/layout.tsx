'use client';

import { DashboardOutlined, GiftOutlined, SafetyOutlined, SettingOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { useEffect, type ReactNode } from 'react';
import { AppShell, type NavItem } from '@/components/layouts/AppShell';
import { RequireAuth } from '@/components/layouts/RequireAuth';
import { useSettings } from '@/features/console/console-api';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import { useSetBrandColor } from '../../providers';

function useNav(): NavItem[] {
  const { t } = useI18n();
  const n = t.shell.nav;
  return [
    { href: '/console', label: n.overview, icon: <DashboardOutlined />, exact: true },
    { href: '/console/customers', label: n.customers, icon: <UserOutlined />, permissions: ['customer.view'] },
    { href: '/console/plans', label: n.plans, icon: <GiftOutlined />, permissions: ['plan.view'] },
    { href: '/console/staff', label: n.staff, icon: <TeamOutlined />, permissions: ['staff.view'] },
    { href: '/console/roles', label: n.roles, icon: <SafetyOutlined />, permissions: ['staff.view'] },
    { href: '/console/settings', label: n.settings, icon: <SettingOutlined />, permissions: ['tenant.settings.view'] },
  ];
}

/** Applies the tenant's brand colour to the whole theme while inside the console. */
function BrandingSync() {
  const { can } = useAuth();
  const setBrand = useSetBrandColor();
  const settings = useSettings(can('tenant.settings.view'));
  const color = settings.data?.branding.primaryColor ?? null;
  useEffect(() => {
    setBrand(color);
    return () => setBrand(null);
  }, [color, setBrand]);
  return null;
}

function Shell({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const { t } = useI18n();
  const nav = useNav();
  return (
    <AppShell nav={nav} workspaceLabel={me?.tenant?.tenantName ?? t.shell.workspace} workspaceSub={t.shell.businessWorkspace} logoUrl={me?.tenant?.logoUrl}>
      <BrandingSync />
      {children}
    </AppShell>
  );
}

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth scope="tenant">
      <Shell>{children}</Shell>
    </RequireAuth>
  );
}
