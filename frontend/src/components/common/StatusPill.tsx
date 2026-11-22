'use client';

import { useI18n } from '@/i18n';
import { alpha } from '@/utils/color';

const COLORS: Record<string, string> = {
  ACTIVE: '#34d399',
  VERIFIED: '#34d399',
  SUSPENDED: '#fbbf24',
  PENDING: '#fbbf24',
  PENDING_APPROVAL: '#fbbf24',
  PENDING_VERIFICATION: '#7dd3fc',
  INVITED: '#7dd3fc',
  FAILED: '#fb7185',
  REJECTED: '#fb7185',
  DEACTIVATED: '#fb7185',
  INACTIVE: '#94a3b8',
  DRAFT: '#94a3b8',
  PAUSED: '#fbbf24',
  ARCHIVED: '#64748b',
  PUBLISHED: '#34d399',
  RETIRED: '#64748b',
  COMPLETED: '#22d3ee',
  PARTIALLY_COMPLETED: 'var(--violet-2)',
  CANCELLED: '#94a3b8',
  DEFAULTED: '#fb7185',
  UPCOMING: '#7dd3fc',
  DUE: '#fbbf24',
  OVERDUE: '#fb7185',
  PAID: '#34d399',
  PARTIALLY_PAID: 'var(--violet-2)',
  WAIVED: '#94a3b8',
  REVERSED: '#fb923c',
  DELIVERED: '#34d399',
};

/** Status colours are tuned for dark surfaces; on the light theme the text is darkened to stay readable. */
export const ink = (c: string) => `color-mix(in srgb, ${c}, var(--ink-mix) var(--ink-amount))`;

/** Glowing status pill. `pulse` animates the dot for live/pending states. Always paired with a text label. */
export function StatusPill({ status, label, pulse }: { status: string; label?: string; pulse?: boolean }) {
  const { t } = useI18n();
  const c = COLORS[status] ?? '#94a3b8';
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 8, padding: '3px 11px 3px 9px', borderRadius: 999,
        fontSize: 12.5, fontWeight: 600, color: ink(c), background: `${alpha(c, 0.08)}`, border: `1px solid ${alpha(c, 0.25)}`, whiteSpace: 'nowrap',
      }}
    >
      <span className={pulse ? 'pulse-dot' : undefined} style={{ width: 7, height: 7, borderRadius: '50%', background: c, display: 'inline-block' }} />
      {label ?? t.common.status[status] ?? status}
    </span>
  );
}
