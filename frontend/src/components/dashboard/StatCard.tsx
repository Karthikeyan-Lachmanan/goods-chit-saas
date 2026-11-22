'use client';

import { Skeleton } from 'antd';
import type { ReactNode } from 'react';
import { AnimatedNumber } from '../common/AnimatedNumber';
import { GlassCard } from '../common/Glass';
import { alpha } from '@/utils/color';

const TONES = {
  violet: ['var(--violet)', 'var(--violet-2)'],
  cyan: ['var(--cyan)', 'var(--cyan-2)'],
  pink: ['var(--pink)', 'var(--pink-2)'],
  amber: ['#d97706', '#fbbf24'],
  emerald: ['#059669', '#34d399'],
} as const;

export type Tone = keyof typeof TONES;

export function StatCard({
  label,
  value,
  icon,
  tone = 'violet',
  hint,
  loading,
  format,
}: {
  label: string;
  value: number | undefined;
  icon: ReactNode;
  tone?: Tone;
  hint?: ReactNode;
  loading?: boolean;
  format?: (n: number) => string;
}) {
  const [from, to] = TONES[tone];
  return (
    <GlassCard interactive padding={22} style={{ overflow: 'hidden', height: '100%' }}>
      <div
        aria-hidden
        style={{
          position: 'absolute', right: -40, top: -40, width: 140, height: 140, borderRadius: '50%',
          background: `radial-gradient(circle, ${alpha(to, 0.2)}, transparent 70%)`, pointerEvents: 'none',
        }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
        <span className="icon-orb" style={{ background: `linear-gradient(135deg, ${from}, ${to})`, color: to }}>
          <span style={{ color: '#fff', display: 'inline-flex' }}>{icon}</span>
        </span>
        <span className="dim" style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      </div>
      {loading || value === undefined ? (
        <Skeleton.Input active size="large" style={{ width: 90 }} />
      ) : (
        <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1 }}>
          <AnimatedNumber value={value} format={format} />
        </div>
      )}
      {hint && <div className="dim" style={{ marginTop: 10, fontSize: 12.5 }}>{hint}</div>}
    </GlassCard>
  );
}
