'use client';

import { motion, type HTMLMotionProps, type Variants } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 18, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
};

export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

interface GlassCardProps extends Omit<HTMLMotionProps<'div'>, 'title'> {
  interactive?: boolean;
  padding?: number | string;
  title?: ReactNode;
  extra?: ReactNode;
  children?: ReactNode;
}

/** Frosted-glass surface. Animates in as part of a `stagger` parent. */
export function GlassCard({ interactive, padding = 24, title, extra, children, className, style, ...rest }: GlassCardProps) {
  return (
    <motion.div
      variants={fadeUp}
      whileHover={interactive ? { y: -4 } : undefined}
      className={`glass ${interactive ? 'glass--interactive' : ''} ${className ?? ''}`}
      style={{ padding, ...style } as CSSProperties}
      {...rest}
    >
      {(title || extra) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' }}>{title}</div>
          {extra}
        </div>
      )}
      {children}
    </motion.div>
  );
}

/** Container that staggers its GlassCard children in. */
export function Stagger({ children, style, className }: { children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" style={style} className={className}>
      {children}
    </motion.div>
  );
}
