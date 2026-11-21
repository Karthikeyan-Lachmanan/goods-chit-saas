'use client';

import Link from 'next/link';
import { useI18n } from '@/i18n';

export default function NotFound() {
  const { t } = useI18n();
  const n = t.auth.notFound;
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      <div className="glass" style={{ padding: '48px 40px', maxWidth: 460 }}>
        <div className="text-gradient" style={{ fontSize: 72, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>404</div>
        <h1 style={{ fontSize: 22, margin: '18px 0 8px' }}>{n.title}</h1>
        <p className="dim" style={{ margin: '0 0 26px' }}>{n.body}</p>
        <Link href="/" style={{ display: 'inline-block', padding: '10px 20px', borderRadius: 12, background: 'var(--grad)', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>
          {n.home}
        </Link>
      </div>
    </main>
  );
}
