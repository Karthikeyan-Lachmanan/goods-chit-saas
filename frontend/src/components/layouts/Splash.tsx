'use client';

import { motion } from 'framer-motion';
import { useI18n } from '@/i18n';
import { BrandMark } from '../common/BrandMark';

/** Full-screen loading state with a breathing logo and orbiting ring. */
export function Splash({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'grid', placeItems: 'center', gap: 22 }}>
        <div style={{ position: 'relative', width: 96, height: 96, display: 'grid', placeItems: 'center' }}>
          <motion.span
            aria-hidden
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 2.4, ease: 'linear' }}
            style={{
              position: 'absolute', inset: 0, borderRadius: '50%',
              background: 'conic-gradient(from 0deg, transparent 0 55%, var(--violet), var(--cyan-2), transparent 95%)',
              WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
              mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
            }}
          />
          <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}>
            <BrandMark size={46} showLabel={false} />
          </motion.span>
        </div>
        <span className="dim" style={{ fontSize: 13.5, letterSpacing: '0.02em' }}>{label ?? t.common.loading}…</span>
      </div>
    </div>
  );
}
