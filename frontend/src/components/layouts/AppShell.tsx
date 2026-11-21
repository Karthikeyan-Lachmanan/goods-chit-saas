'use client';

import { LogoutOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { App, Avatar, Button, Drawer, Dropdown, Grid, Tooltip } from 'antd';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { roleLabel } from '@/features/console/permission-groups';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import { BrandMark } from '../common/BrandMark';
import { LanguageSwitch } from '../common/LanguageSwitch';

export interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Shown only when the user holds every listed permission. */
  permissions?: string[];
  badge?: string;
  exact?: boolean;
}

const SIDEBAR_W = 264;
const SIDEBAR_COLLAPSED_W = 84;

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

function NavList({ items, collapsed, onNavigate }: { items: NavItem[]; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const isActive = (i: NavItem) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`));
  return (
    <nav aria-label={t.shell.mainNav} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 12px' }}>
      {items.map((item) => {
        const active = isActive(item);
        const link = (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            style={{
              position: 'relative', display: 'flex', alignItems: 'center', gap: 14, height: 46,
              padding: collapsed ? 0 : '0 14px', justifyContent: collapsed ? 'center' : 'flex-start',
              borderRadius: 14, color: active ? '#fff' : 'rgba(226,232,255,0.66)', fontWeight: 600, fontSize: 14,
              textDecoration: 'none', transition: 'color .2s',
            }}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                style={{
                  position: 'absolute', inset: 0, borderRadius: 14,
                  background: 'linear-gradient(120deg, rgba(124,92,255,0.28), rgba(34,211,238,0.12))',
                  border: '1px solid rgba(167,139,250,0.35)', boxShadow: '0 10px 30px -12px rgba(124,92,255,0.7)',
                }}
              />
            )}
            <span style={{ position: 'relative', fontSize: 18, display: 'inline-flex' }}>{item.icon}</span>
            {!collapsed && <span style={{ position: 'relative', flex: 1 }}>{item.label}</span>}
            {!collapsed && item.badge && (
              <span style={{ position: 'relative', fontSize: 10.5, padding: '2px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.08)', color: 'rgba(226,232,255,0.6)' }}>
                {item.badge}
              </span>
            )}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href} title={item.label} placement="right">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

export function AppShell({ nav, children, workspaceLabel, workspaceSub }: { nav: NavItem[]; children: ReactNode; workspaceLabel: string; workspaceSub: string }) {
  const { me, logout, can } = useAuth();
  const { t } = useI18n();
  const { message } = App.useApp();
  const router = useRouter();
  const pathname = usePathname();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem('gc.sidebarCollapsed') === '1');
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem('gc.sidebarCollapsed', c ? '0' : '1');
      } catch {
        /* storage unavailable */
      }
      return !c;
    });
  };

  const items = nav.filter((i) => !i.permissions || can(...i.permissions));
  const activeItem = [...items]
    .sort((a, b) => b.href.length - a.href.length)
    .find((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`)));
  const width = collapsed ? SIDEBAR_COLLAPSED_W : SIDEBAR_W;

  const onLogout = async () => {
    await logout();
    message.success(t.shell.signedOut);
    router.replace('/login');
  };

  const sidebarInner = (isCollapsed: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', paddingBlock: 22 }}>
      <div style={{ padding: isCollapsed ? '0 0 26px' : '0 24px 26px', display: 'flex', justifyContent: isCollapsed ? 'center' : 'flex-start' }}>
        <Link href="/" style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
          <BrandMark showLabel={!isCollapsed} />
        </Link>
      </div>
      {!isCollapsed && (
        <div style={{ margin: '0 16px 20px', padding: '12px 14px', borderRadius: 14, background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="dim" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{workspaceSub}</div>
          <div style={{ fontWeight: 700, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{workspaceLabel}</div>
        </div>
      )}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <NavList items={items} collapsed={isCollapsed} onNavigate={() => setMobileOpen(false)} />
      </div>
      {!isMobile && (
        <div style={{ padding: '0 12px', display: 'flex', justifyContent: isCollapsed ? 'center' : 'flex-end' }}>
          <Button type="text" aria-label={isCollapsed ? t.shell.expand : t.shell.collapse} icon={isCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />} onClick={toggle} />
        </div>
      )}
    </div>
  );

  return (
    <div style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <motion.aside
          animate={{ width }}
          transition={{ type: 'spring', stiffness: 300, damping: 32 }}
          className="glass"
          style={{ position: 'fixed', top: 14, left: 14, bottom: 14, borderRadius: 24, zIndex: 20, overflow: 'hidden' }}
        >
          {sidebarInner(collapsed)}
        </motion.aside>
      )}
      <Drawer open={isMobile && mobileOpen} onClose={() => setMobileOpen(false)} placement="left" size={SIDEBAR_W} closable={false} styles={{ body: { padding: 0 } }}>
        {sidebarInner(false)}
      </Drawer>

      <motion.div animate={{ paddingLeft: isMobile ? 0 : width + 14 }} transition={{ type: 'spring', stiffness: 300, damping: 32 }}>
        <header
          className="glass"
          style={{
            position: 'sticky', top: 14, zIndex: 15, margin: '14px 14px 0', borderRadius: 20, height: 64,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px 0 18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            {isMobile && <Button type="text" aria-label={t.shell.openNav} icon={<MenuOutlined />} onClick={() => setMobileOpen(true)} />}
            {isMobile ? <BrandMark size={28} /> : (
              <span style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <span className="dim">{workspaceLabel}</span>
                {activeItem && (
                  <>
                    <span className="dim" aria-hidden>/</span>
                    <span style={{ fontWeight: 700 }}>{activeItem.label}</span>
                  </>
                )}
              </span>
            )}
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          {!isMobile && <LanguageSwitch size="small" />}
          {me && (
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  ...(isMobile ? [{ key: 'lang', label: <LanguageSwitch size="small" /> }, { type: 'divider' as const }] : []),
                  { key: 'who', label: <div style={{ padding: '4px 0' }}><div style={{ fontWeight: 700 }}>{me.user.name}</div><div className="dim" style={{ fontSize: 12 }}>{me.user.email}</div></div>, disabled: true },
                  { type: 'divider' },
                  { key: 'logout', icon: <LogoutOutlined />, label: t.shell.signOut, danger: true, onClick: onLogout },
                ],
              }}
            >
              <button
                type="button"
                aria-label={t.shell.accountMenu}
                style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', padding: '6px 8px', borderRadius: 14 }}
              >
                {!isMobile && (
                  <span style={{ textAlign: 'right', lineHeight: 1.25 }}>
                    <span style={{ display: 'block', fontWeight: 700, fontSize: 13.5 }}>{me.user.name}</span>
                    <span className="dim" style={{ display: 'block', fontSize: 12 }}>{me.role?.roleName ? roleLabel(me.role.roleName, t) : me.scope === 'platform' ? t.shell.superAdmin : ''}</span>
                  </span>
                )}
                <Avatar size={38} style={{ background: 'linear-gradient(135deg,#7c5cff,#22d3ee)', fontWeight: 700 }}>{initials(me.user.name)}</Avatar>
              </button>
            </Dropdown>
          )}
          </span>
        </header>

        <motion.main
          key={pathname}
          initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          style={{ padding: isMobile ? '28px 16px 48px' : '36px 34px 56px', maxWidth: 1480 }}
        >
          {children}
        </motion.main>
      </motion.div>
    </div>
  );
}
