import { GiftOutlined, SettingOutlined, TeamOutlined, UserOutlined, WalletOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import type { Dict } from '@/i18n/en';

/** Built-in roles are stored in English; show them in the viewer's language (custom names stay as typed). */
export const roleLabel = (name: string, t: Dict) => t.team.systemRoles[name] ?? name;
export const roleDescription = (name: string, description: string | null | undefined, t: Dict) => t.team.systemRoleDescriptions[name] ?? description;
export const permissionLabel = (key: string, fallback: string, t: Dict) => t.team.permissions[key] ?? fallback;
export const groupLabel = (key: string, fallback: string, t: Dict) => t.team.groups[key] ?? fallback;

/** Presentation metadata for permission groups. */
export const PERMISSION_GROUPS: Record<string, { label: string; icon: ReactNode; tone: string }> = {
  customer: { label: 'Customers', icon: <UserOutlined />, tone: 'var(--violet)' },
  plan: { label: 'Chit plans', icon: <GiftOutlined />, tone: '#22d3ee' },
  payment: { label: 'Payments', icon: <WalletOutlined />, tone: 'var(--pink-2)' },
  tenant: { label: 'Workspace', icon: <SettingOutlined />, tone: '#38bdf8' },
  staff: { label: 'Staff & roles', icon: <TeamOutlined />, tone: '#fb7185' },
};

/** A customer's plan, EMIs and goods delivery are all handled from the Customers page. */
const FOLDED: Record<string, string> = { subscription: 'customer', fulfilment: 'customer' };

/** The group a permission key belongs to (its prefix, with plan/delivery folded into Customers). */
export const groupOf = (key: string) => {
  const prefix = key.split('.')[0]!;
  return FOLDED[prefix] ?? prefix;
};

export function groupPermissions<T extends { key: string }>(perms: T[]) {
  const groups = new Map<string, T[]>();
  for (const p of perms) {
    const g = groupOf(p.key);
    groups.set(g, [...(groups.get(g) ?? []), p]);
  }
  return [...groups.entries()].map(([key, items]) => ({ key, meta: PERMISSION_GROUPS[key] ?? { label: key, icon: <SettingOutlined />, tone: '#94a3b8' }, items }));
}
