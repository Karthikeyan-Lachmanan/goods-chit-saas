'use client';

import { MailOutlined, PhoneFilled } from '@ant-design/icons';
import { useI18n } from '@/i18n';
import type { PublicBranding, SupportPhone } from '@/types/api';

/** The business's support numbers, newest list first, falling back to the single legacy number. */
export function supportPhonesOf(b: Pick<PublicBranding, 'supportPhone' | 'supportPhones'>): SupportPhone[] {
  if (b.supportPhones?.length) return b.supportPhones;
  return b.supportPhone ? [{ label: null, number: b.supportPhone }] : [];
}

const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

/** Tap-to-call support numbers (and email) shown on the public customer pages. Renders nothing when none are set. */
export function SupportContacts({ b, showEmail = false, style }: { b: PublicBranding; showEmail?: boolean; style?: React.CSSProperties }) {
  const { t } = useI18n();
  const phones = supportPhonesOf(b);
  const email = showEmail ? b.supportEmail : null;
  if (!phones.length && !email) return null;
  return (
    <div style={{ textAlign: 'center', ...style }}>
      <div className="dim" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>{t.site.support.title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {phones.map((p) => (
          <a key={`${p.number}-${p.label ?? ''}`} href={telHref(p.number)} className="support-chip" aria-label={t.site.support.call(p.label ? `${p.label} ${p.number}` : p.number)}>
            <span className="support-chip__icon"><PhoneFilled /></span>
            <span style={{ display: 'grid', lineHeight: 1.2, textAlign: 'left' }}>
              {p.label && <span className="dim" style={{ fontSize: 11.5, fontWeight: 600 }}>{p.label}</span>}
              <span style={{ fontWeight: 700, fontSize: 14 }}>{p.number}</span>
            </span>
          </a>
        ))}
        {email && (
          <a href={`mailto:${email}`} className="support-chip">
            <span className="support-chip__icon"><MailOutlined /></span>
            <span style={{ fontWeight: 600, fontSize: 13.5 }}>{email}</span>
          </a>
        )}
      </div>
    </div>
  );
}
