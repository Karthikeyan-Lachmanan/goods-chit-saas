'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useApplyBranding } from '@/features/customers/public-api';
import { PLATFORM_NAME } from '@/services/tenant/host-context';
import type { PublicBranding } from '@/types/api';
import { BrandMark } from '../common/BrandMark';
import { LanguageSwitch } from '../common/LanguageSwitch';
import { useI18n } from '@/i18n';

/** Centered glass card used by registration, verification, sign-in and password pages. */
export function PublicAuthLayout({
  branding,
  title,
  subtitle,
  children,
  footer,
  width = 460,
}: {
  branding?: PublicBranding;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useApplyBranding(branding);
  const { t } = useI18n();
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 'clamp(20px, 5vw, 56px) 16px', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 16, right: 16 }}><LanguageSwitch size="small" /></div>
      <Link href="/" style={{ color: 'inherit', textDecoration: 'none', marginBottom: 'clamp(22px, 4vw, 40px)' }}>
        <BrandMark label={branding?.displayName ?? PLATFORM_NAME} />
      </Link>
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="glass"
        style={{ width: '100%', maxWidth: width, padding: 'clamp(24px, 4vw, 38px)', borderRadius: 28 }}
      >
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</h1>
        {subtitle && <p className="dim" style={{ margin: '8px 0 24px', lineHeight: 1.55 }}>{subtitle}</p>}
        {children}
      </motion.div>
      {footer && <div style={{ marginTop: 22, fontSize: 13.5, textAlign: 'center' }}>{footer}</div>}
      {branding && (branding.supportEmail || branding.supportPhone) && (
        <div className="dim" style={{ marginTop: 18, fontSize: 12.5, textAlign: 'center' }}>
          {t.auth.needHelp} {[branding.supportEmail, branding.supportPhone].filter(Boolean).join(' · ')}
        </div>
      )}
    </div>
  );
}
