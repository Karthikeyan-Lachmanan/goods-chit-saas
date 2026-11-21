'use client';

import { CopyOutlined, DownloadOutlined, ExportOutlined, QrcodeOutlined, ShareAltOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Modal, QRCode, Space } from 'antd';
import type { ButtonProps } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useDomains } from '@/features/console/console-api';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import { currentHostKind } from '@/services/tenant/host-context';

/**
 * The business's public sign-up address. On the business's own host that is the
 * current origin; from the central console it is the primary domain.
 */
export function useSignupBaseUrl(enabled = true): { base: string | null; loading: boolean } {
  const { can } = useAuth();
  const [host, setHost] = useState<'platform' | 'tenant' | null>(null);
  useEffect(() => setHost(currentHostKind()), []);
  const domains = useDomains(enabled && host === 'platform' && can('tenant.settings.view'));
  if (host === null) return { base: null, loading: true };
  if (host === 'tenant') return { base: window.location.origin, loading: false };
  const primary = domains.data?.find((d) => d.isPrimary && d.isActive);
  if (!primary) return { base: null, loading: domains.isLoading };
  const port = window.location.port ? `:${window.location.port}` : '';
  return { base: `${window.location.protocol}//${primary.domain}${port}`, loading: false };
}

/** Button + dialog to share the self sign-up page: whole catalogue, or one plan pre-selected. */
export function SignupLinkButton({
  planId,
  planName,
  businessName,
  label,
  ...button
}: { planId?: string; planName?: string; businessName?: string; label?: string } & Omit<ButtonProps, 'onClick'>) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  return (
    <>
      <Button icon={<ShareAltOutlined />} {...button} onClick={() => setOpen(true)}>{label ?? t.share.button}</Button>
      <SignupLinkModal open={open} onClose={() => setOpen(false)} planId={planId} planName={planName} businessName={businessName} />
    </>
  );
}

function SignupLinkModal({ open, onClose, planId, planName, businessName }: { open: boolean; onClose: () => void; planId?: string; planName?: string; businessName?: string }) {
  const { message } = App.useApp();
  const { me } = useAuth();
  const { t } = useI18n();
  const x = t.share;
  const { base, loading } = useSignupBaseUrl(open);
  const qrWrap = useRef<HTMLDivElement>(null);
  const url = base ? `${base}/join${planId ? `?plan=${planId}` : ''}` : null;
  const name = businessName ?? me?.tenant?.tenantName ?? x.us;
  const text = planName ? x.messagePlan(planName, name, url ?? '') : x.message(name, url ?? '');

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      message.success(x.copied);
    } catch {
      message.info(x.copyManually);
    }
  };

  const downloadQr = () => {
    const canvas = qrWrap.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${(planName ?? 'signup').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-qr.png`;
    a.click();
  };

  return (
    <Modal open={open} onCancel={onClose} footer={null} width={520} title={planName ? x.titlePlan(planName) : x.title} destroyOnHidden>
      <p className="dim" style={{ marginTop: 0 }}>
        {planName ? x.leadPlan : x.lead} {x.leadTail}
      </p>
      {!url ? (
        loading ? null : (
          <Alert type="warning" showIcon title={x.unavailableTitle} description={x.unavailableBody} />
        )
      ) : (
        <>
          <Space.Compact style={{ width: '100%' }}>
            <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label={x.linkLabel} />
            <Button type="primary" icon={<CopyOutlined />} onClick={copy}>{x.copy}</Button>
          </Space.Compact>
          <div style={{ display: 'flex', gap: 20, alignItems: 'center', marginTop: 20, flexWrap: 'wrap' }}>
            <div ref={qrWrap} style={{ padding: 10, borderRadius: 16, background: '#fff' }}>
              <QRCode value={url} size={168} color="#111827" bgColor="#ffffff" bordered={false} type="canvas" />
            </div>
            <div style={{ display: 'grid', gap: 10, flex: 1, minWidth: 180 }}>
              <div className="dim" style={{ fontSize: 13 }}><QrcodeOutlined /> {x.qrHint}</div>
              <Button icon={<WhatsAppOutlined />} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">{x.whatsapp}</Button>
              <Button icon={<DownloadOutlined />} onClick={downloadQr}>{x.downloadQr}</Button>
              <Button icon={<ExportOutlined />} href={url} target="_blank" rel="noopener noreferrer">{x.open}</Button>
            </div>
          </div>
          {base && (
            <div className="dim" style={{ fontSize: 12.5, marginTop: 16 }}>
              {x.memberHintA}<a href={`${base}/my-chit`} target="_blank" rel="noopener noreferrer">{base.replace(/^https?:\/\//, '')}/my-chit</a>{x.memberHintB}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
