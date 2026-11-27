'use client';

import { CheckOutlined, CopyOutlined, MobileOutlined, WalletOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useState } from 'react';
import { GlassCard } from '@/components/common/Glass';
import { useI18n } from '@/i18n';
import type { PublicBranding } from '@/types/api';

/** First UPI ID (name@bank) in the free-text field, for the "open UPI app" link. */
const UPI_ID = /[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.]{1,63}/;

function upiLink(text: string, payee: string): string | null {
  const id = text.match(UPI_ID)?.[0];
  return id ? `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(payee)}&cu=INR` : null;
}

/**
 * How to pay the business: its QR code and/or UPI ID / number, set in console Settings.
 * Renders nothing when the business has not added either.
 */
export function PaymentInfo({ b, style }: { b: PublicBranding; style?: React.CSSProperties }) {
  const { t } = useI18n();
  const p = t.site.pay;
  const [copied, setCopied] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const upi = b.paymentUpi?.trim() || null;
  const qr = b.paymentQrUrl || null;
  if (!upi && !qr) return null;
  const link = upi ? upiLink(upi, b.displayName) : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(upi!);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the text is still selectable */
    }
  };

  return (
    <GlassCard initial="hidden" animate="show" padding={22} style={style}>
      <div style={{ display: 'flex', gap: 22, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
        {qr && (
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label={p.qrAlt(b.displayName)}
            style={{ display: 'block', padding: 10, borderRadius: 16, background: '#fff', border: 0, cursor: 'zoom-in', boxShadow: '0 6px 20px -10px rgb(0 0 0 / 0.35)', flexShrink: 0 }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- small cached API image */}
            <img src={qr} alt={p.qrAlt(b.displayName)} width={200} height={200} decoding="async" style={{ display: 'block', width: 200, height: 200, objectFit: 'contain' }} />
          </button>
        )}
        {qr && (
          <Modal open={zoomed} onCancel={() => setZoomed(false)} footer={null} centered width={460} title={p.title} destroyOnHidden>
            <div style={{ padding: 12, borderRadius: 16, background: '#fff' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- small cached API image */}
              <img src={qr} alt={p.qrAlt(b.displayName)} style={{ display: 'block', width: '100%', height: 'auto', maxHeight: '70vh', objectFit: 'contain' }} />
            </div>
          </Modal>
        )}
        <div style={{ flex: '1 1 240px', minWidth: 0, maxWidth: 440 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800, fontSize: 18 }}>
            <WalletOutlined style={{ color: 'var(--c-violet-soft)' }} /> {p.title}
          </div>
          <p className="dim" style={{ fontSize: 13.5, margin: '6px 0 14px', lineHeight: 1.55 }}>{p.lead(b.displayName)}</p>
          {upi && (
            <div style={{ padding: '10px 12px', borderRadius: 14, background: 'var(--surface-2)', border: '1px solid var(--line)', marginBottom: 12 }}>
              <div className="dim" style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 2 }}>{p.upi}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="mono" style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, wordBreak: 'break-all', userSelect: 'all' }}>{upi}</span>
                <Button size="small" icon={copied ? <CheckOutlined /> : <CopyOutlined />} onClick={copy}>{copied ? p.copied : p.copy}</Button>
              </div>
            </div>
          )}
          {link && (
            <a href={link}>
              <Button type="primary" icon={<MobileOutlined />} block style={{ marginBottom: 10 }}>{p.openApp}</Button>
            </a>
          )}
          <div className="dim" style={{ fontSize: 12 }}>{p.note}</div>
        </div>
      </div>
    </GlassCard>
  );
}
