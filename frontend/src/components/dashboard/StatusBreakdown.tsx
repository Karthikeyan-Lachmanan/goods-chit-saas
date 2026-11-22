'use client';

import { CheckCircleFilled, ExclamationCircleFilled, StopFilled } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';
import { ink } from '../common/StatusPill';

export interface StatusSegment {
  key: string;
  label: string;
  value: number;
  /** Reserved status colour; always paired with an icon + label, never colour alone. */
  color: string;
  icon: ReactNode;
}

export const TENANT_STATUS_SEGMENTS = (counts: { ACTIVE: number; SUSPENDED: number; DEACTIVATED: number }): StatusSegment[] => [
  { key: 'ACTIVE', label: 'Active', value: counts.ACTIVE, color: 'var(--c-green)', icon: <CheckCircleFilled /> },
  { key: 'SUSPENDED', label: 'Suspended', value: counts.SUSPENDED, color: 'var(--c-amber)', icon: <ExclamationCircleFilled /> },
  { key: 'DEACTIVATED', label: 'Deactivated', value: counts.DEACTIVATED, color: 'var(--c-red)', icon: <StopFilled /> },
];

/**
 * Part-to-whole of a few states: one segmented bar (2px surface gaps, rounded
 * ends) + a legend that carries the counts, per-segment hover tooltips, and a
 * screen-reader table.
 */
export function StatusBreakdown({ segments: raw, unit = 'tenants' }: { segments: StatusSegment[]; unit?: string }) {
  const { t } = useI18n();
  // Status labels in the viewer's language.
  const segments = raw.map((s) => ({ ...s, label: t.common.status[s.key] ?? s.label }));
  const total = segments.reduce((s, x) => s + x.value, 0);
  const visible = segments.filter((s) => s.value > 0);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);

  return (
    <div>
      <div
        role="img"
        aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(', ')}
        style={{ display: 'flex', gap: 2, height: 14, borderRadius: 4, overflow: 'hidden', background: 'var(--surface-2)' }}
      >
        {visible.map((s, i) => (
          <Tooltip key={s.key} title={<span><strong>{s.label}</strong> · {s.value} {unit} ({pct(s.value)}%)</span>}>
            <motion.div
              initial={{ flexGrow: 0 }}
              animate={{ flexGrow: s.value }}
              transition={{ duration: 1, delay: 0.15 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
              style={{ flexBasis: 0, minWidth: 6, background: s.color, cursor: 'default', borderRadius: 4 }}
            />
          </Tooltip>
        ))}
      </div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '18px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(108px, 1fr))', gap: 12 }}>
        {segments.map((s) => (
          <li key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--surface-1)', border: '1px solid var(--line)' }}>
            <span style={{ color: ink(s.color), fontSize: 16, display: 'inline-flex' }} aria-hidden>{s.icon}</span>
            <span style={{ minWidth: 0 }}>
              <span className="dim" style={{ display: 'block', fontSize: 12.5 }}>{s.label}</span>
              <span style={{ fontWeight: 700, fontSize: 17 }}>{s.value}</span>
              <span className="dim" style={{ fontSize: 12, marginLeft: 6 }}>{pct(s.value)}%</span>
            </span>
          </li>
        ))}
      </ul>
      <table style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        <caption>{t.admin.breakdownCaption}</caption>
        <tbody>
          {segments.map((s) => (
            <tr key={s.key}><th scope="row">{s.label}</th><td>{s.value}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
